<?php
declare(strict_types=1);

require __DIR__ . '/auth_guard.php';
require_once __DIR__ . '/voice_language.php';

const LOCAL_ELEVENLABS_CONFIG_PATH = '/Users/ericdequartel/Library/Containers/com.eltima.cmd1.mas/Data/.COVolumes/_Bluehost/private/elevenlabs_config.php';

if (!audiocreator_is_authenticated()) {
    header('Location: ./index.php');
    exit;
}
if (!audiocreator_is_developer()) {
    http_response_code(403);
    exit('Ontwikkelaarstoegang vereist.');
}

audiocreator_start_session();
if (empty($_SESSION['add_voice_csrf'])) {
    $_SESSION['add_voice_csrf'] = bin2hex(random_bytes(32));
}

function add_voice_escape(string $value): string
{
    return htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

function add_voice_config_paths(): array
{
    $paths = [];

    $environmentPath = getenv('ELEVENLABS_CONFIG_PATH');
    if (is_string($environmentPath) && trim($environmentPath) !== '') {
        $paths[] = trim($environmentPath);
    }

    $serverEnvironmentPath = $_SERVER['ELEVENLABS_CONFIG_PATH'] ?? '';
    if (is_string($serverEnvironmentPath) && trim($serverEnvironmentPath) !== '') {
        $paths[] = trim($serverEnvironmentPath);
    }

    $documentRoot = realpath((string)($_SERVER['DOCUMENT_ROOT'] ?? ''));
    if ($documentRoot !== false) {
        $paths[] = dirname($documentRoot) . '/private/elevenlabs_config.php';
    }

    $paths[] = dirname(__DIR__, 2) . '/private/elevenlabs_config.php';
    $paths[] = dirname(__DIR__) . '/private/elevenlabs_config.php';

    if (PHP_OS_FAMILY === 'Darwin') {
        $paths[] = LOCAL_ELEVENLABS_CONFIG_PATH;
    }

    return array_values(array_unique($paths));
}

function add_voice_config_path(): string
{
    static $resolvedPath = null;
    if (is_string($resolvedPath)) {
        return $resolvedPath;
    }

    foreach (add_voice_config_paths() as $path) {
        if (is_file($path) && is_readable($path)) {
            $resolvedPath = $path;
            return $resolvedPath;
        }
    }

    throw new RuntimeException(
        'Het ElevenLabs-configuratiebestand kon niet worden gevonden. '
        . 'Controleer het serverpad of stel ELEVENLABS_CONFIG_PATH in.'
    );
}

function add_voice_load_config(): array
{
    $configPath = add_voice_config_path();
    if (!is_readable($configPath)) {
        throw new RuntimeException('Het ElevenLabs-configuratiebestand kan niet worden gelezen.');
    }

    $config = require $configPath;
    if (!is_array($config)) {
        throw new RuntimeException('Het ElevenLabs-configuratiebestand bevat geen geldige lijst.');
    }
    if (!isset($config['voices']) || !is_array($config['voices'])) {
        $config['voices'] = [];
    }

    return $config;
}

function add_voice_save_config(array $config): void
{
    $configPath = add_voice_config_path();
    $directory = dirname($configPath);
    if (!is_writable($configPath) || !is_writable($directory)) {
        throw new RuntimeException('Het ElevenLabs-configuratiebestand is niet schrijfbaar.');
    }

    $backupPath = $configPath . '.backup-' . date('Ymd-His') . '-' . bin2hex(random_bytes(4));
    if (!copy($configPath, $backupPath)) {
        throw new RuntimeException('De reservekopie van de configuratie kon niet worden gemaakt.');
    }

    $contents = "<?php\n";
    $contents .= "declare(strict_types=1);\n\n";
    $contents .= 'return ' . var_export($config, true) . ";\n";

    $temporaryPath = tempnam($directory, 'elevenlabs-config-');
    if ($temporaryPath === false) {
        throw new RuntimeException('Er kon geen tijdelijk configuratiebestand worden gemaakt.');
    }

    try {
        if (file_put_contents($temporaryPath, $contents, LOCK_EX) === false) {
            throw new RuntimeException('De nieuwe configuratie kon niet worden opgeslagen.');
        }

        $permissions = fileperms($configPath);
        if ($permissions !== false) {
            chmod($temporaryPath, $permissions & 0777);
        }

        if (!rename($temporaryPath, $configPath)) {
            throw new RuntimeException('De nieuwe configuratie kon niet worden geactiveerd.');
        }
        if (function_exists('opcache_invalidate')) {
            opcache_invalidate($configPath, true);
        }
    } finally {
        if (is_file($temporaryPath)) {
            unlink($temporaryPath);
        }
    }
}

function add_voice_update(array $config, array $values, ?string $editSlug, bool $makeDefault): array
{
    $voices = $config['voices'];
    $slug = $values['slug'];
    $previous = $editSlug === null ? [] : ($voices[$editSlug] ?? null);
    if (!is_array($previous)) {
        throw new RuntimeException('De geselecteerde stem bestaat niet meer.');
    }
    if ($slug !== $editSlug && !preg_match('/^[a-z0-9][a-z0-9_-]{1,49}$/', $slug)) {
        throw new RuntimeException('De sleutel moet 2 tot 50 kleine letters, cijfers, streepjes of liggende streepjes bevatten.');
    }
    if ($values['name'] === '') {
        throw new RuntimeException('Naam is verplicht.');
    }
    if (!preg_match('/^[A-Za-z0-9_-]{10,100}$/', $values['voice_id'])) {
        throw new RuntimeException('Het ElevenLabs-stem-ID is ongeldig.');
    }
    if ($values['language'] === '') {
        throw new RuntimeException('Taal is verplicht.');
    }
    if ($values['voice_link'] !== '' && !filter_var($values['voice_link'], FILTER_VALIDATE_URL)) {
        throw new RuntimeException('De ElevenLabs-link is ongeldig.');
    }
    if ($slug !== $editSlug && array_key_exists($slug, $voices)) {
        throw new RuntimeException('Deze sleutel bestaat al.');
    }
    foreach ($voices as $key => $voice) {
        if ((string)$key !== $editSlug && is_array($voice) && ($voice['voice_id'] ?? '') === $values['voice_id']) {
            throw new RuntimeException('Dit stem-ID bestaat al.');
        }
    }

    $voice = $previous;
    $voice['name'] = $values['name'];
    $voice['voice_id'] = $values['voice_id'];
    $voice['language'] = $values['language'];
    $code = voice_language_code($values);
    if ($code !== '') {
        $voice['language_code'] = $code;
    } elseif (($previous['language'] ?? '') !== $values['language']) {
        unset($voice['language_code']);
    }
    if ($values['voice_link'] === '') {
        unset($voice['voice_link']);
    } else {
        $voice['voice_link'] = $values['voice_link'];
    }

    if ($editSlug !== null && $editSlug !== $slug) {
        $voices = array_combine(
            array_map(static fn ($key) => (string)$key === $editSlug ? $slug : $key, array_keys($voices)),
            array_values($voices)
        );
    }
    $voices[$slug] = $voice;
    $config['voices'] = $voices;
    $wasDefault = !empty($previous['voice_id']) && ($config['default_voice_id'] ?? '') === $previous['voice_id'];
    if ($makeDefault || $wasDefault) {
        $config['default_voice_id'] = $values['voice_id'];
    }

    return $config;
}

function add_voice_delete(array $config, string $slug): array
{
    $voice = $config['voices'][$slug] ?? null;
    if (!is_array($voice)) {
        throw new RuntimeException('De geselecteerde stem bestaat niet meer.');
    }

    unset($config['voices'][$slug]);
    if (!empty($voice['voice_id']) && ($config['default_voice_id'] ?? '') === $voice['voice_id']) {
        $firstRemainingVoice = reset($config['voices']);
        $config['default_voice_id'] = (string)($firstRemainingVoice['voice_id'] ?? '');
    }

    return $config;
}

$initialValues = [
    'slug' => '',
    'name' => '',
    'voice_id' => '',
    'language' => 'Nederlands',
    'voice_link' => '',
];
$values = $initialValues;
$config = ['voices' => []];
$editSlug = null;
$makeDefault = false;
$error = '';
$success = '';
$lock = null;
$isPost = $_SERVER['REQUEST_METHOD'] === 'POST';
if ($isPost && !hash_equals((string)$_SESSION['add_voice_csrf'], (string)($_POST['csrf'] ?? ''))) {
    $error = 'Het formulier is verlopen. Vernieuw de pagina en probeer opnieuw.';
}

try {
    if ($isPost && $error === '') {
        // Keep the read and write together, even though saving replaces the config file.
        $lock = @fopen(add_voice_config_path() . '.lock', 'c');
        if ($lock === false || !flock($lock, LOCK_EX)) {
            throw new RuntimeException('De stemmen konden niet worden vergrendeld voor deze wijziging.');
        }
    }

    $config = add_voice_load_config();
    if ($isPost && $error === '') {
        $action = (string)($_POST['action'] ?? 'add');
        if ($action === 'delete') {
            $slug = (string)($_POST['slug'] ?? '');
            $updatedConfig = add_voice_delete($config, $slug);
            $name = (string)($config['voices'][$slug]['name'] ?? $slug);
            $message = 'De stem ' . $name . ' is verwijderd.';
        } elseif ($action === 'add' || $action === 'edit') {
            $editSlug = $action === 'edit' ? (string)($_POST['original_slug'] ?? '') : null;
            foreach (array_keys($values) as $field) {
                $values[$field] = trim((string)($_POST[$field] ?? ''));
            }
            if ($values['slug'] !== $editSlug) {
                $values['slug'] = strtolower($values['slug']);
            }
            $makeDefault = isset($_POST['make_default']);
            $updatedConfig = add_voice_update($config, $values, $editSlug, $makeDefault);
            $message = $action === 'edit' ? 'De stem is aangepast.' : 'De stem is toegevoegd.';
        } else {
            throw new RuntimeException('Onbekende actie.');
        }

        add_voice_save_config($updatedConfig);
        $config = $updatedConfig;
        $success = $message;
        $editSlug = null;
        $values = $initialValues;
        $makeDefault = false;
    } elseif (!$isPost && isset($_GET['edit']) && is_string($_GET['edit'])) {
        $selectedSlug = $_GET['edit'];
        $voice = $config['voices'][$selectedSlug] ?? null;
        if (!is_array($voice)) {
            throw new RuntimeException('De geselecteerde stem bestaat niet meer.');
        }
        $editSlug = $selectedSlug;
        foreach (array_keys($values) as $field) {
            $values[$field] = (string)($voice[$field] ?? $values[$field]);
        }
        $values['slug'] = $editSlug;
        $makeDefault = $values['voice_id'] !== '' && ($config['default_voice_id'] ?? '') === $values['voice_id'];
    }
} catch (Throwable $exception) {
    $error = $exception->getMessage();
} finally {
    if (is_resource($lock)) {
        fclose($lock);
    }
}
?>
<!doctype html>
<html lang="nl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Stemmen beheren - Sound Creator</title>
  <link rel="stylesheet" href="./tabler/core/dist/css/tabler.min.css" />
  <link rel="stylesheet" href="./tabler/icons-webfont/dist/tabler-icons.min.css" />
  <link rel="stylesheet" href="./elevenlabs-howler.css?v=<?= (int)filemtime(__DIR__ . '/elevenlabs-howler.css') ?>" />
</head>
<body>
  <div class="page">
    <header class="navbar navbar-expand-md d-print-none">
      <div class="container-xl">
        <div class="navbar-brand navbar-brand-autodark">
          <span class="avatar avatar-sm bg-primary-lt me-2">
            <i class="ti ti-microphone"></i>
          </span>
          Stemmen beheren
        </div>
        <div class="ms-auto">
          <a class="btn btn-primary" href="./index.php">
            <i class="ti ti-arrow-left me-1"></i>
            Terug naar Sound Creator
          </a>
        </div>
      </div>
    </header>

    <div class="page-wrapper">
      <div class="page-body">
        <main class="container-xl">
          <div class="card audio-card">
            <div class="card-header">
              <h1 class="card-title"><?= $editSlug === null ? 'Nieuwe ElevenLabs-stem' : 'ElevenLabs-stem aanpassen' ?></h1>
            </div>
            <form method="post" action="./add_voice.php" autocomplete="off">
              <input type="hidden" name="action" value="<?= $editSlug === null ? 'add' : 'edit' ?>" />
              <?php if ($editSlug !== null): ?>
                <input type="hidden" name="original_slug" value="<?= add_voice_escape($editSlug) ?>" />
              <?php endif; ?>
              <input type="hidden" name="csrf" value="<?= add_voice_escape((string)$_SESSION['add_voice_csrf']) ?>" />
              <div class="card-body">
                <?php if ($error !== ''): ?>
                  <div class="alert alert-danger" role="alert"><?= add_voice_escape($error) ?></div>
                <?php endif; ?>
                <?php if ($success !== ''): ?>
                  <div class="alert alert-success" role="status"><?= add_voice_escape($success) ?></div>
                <?php endif; ?>

                <div class="row g-3">
                  <div class="col-12 col-md-6">
                    <label class="form-label" for="slug">Sleutel</label>
                    <input id="slug" class="form-control" name="slug" value="<?= add_voice_escape($values['slug']) ?>" placeholder="bijvoorbeeld: ruth" required />
                    <div class="form-hint">Unieke korte naam met kleine letters, cijfers, - of _.</div>
                  </div>
                  <div class="col-12 col-md-6">
                    <label class="form-label" for="name">Weergavenaam</label>
                    <input id="name" class="form-control" name="name" value="<?= add_voice_escape($values['name']) ?>" placeholder="Bijvoorbeeld: Ruth" required />
                  </div>
                  <div class="col-12">
                    <label class="form-label" for="voice_id">ElevenLabs-stem-ID</label>
                    <input id="voice_id" class="form-control" name="voice_id" value="<?= add_voice_escape($values['voice_id']) ?>" required />
                  </div>
                  <div class="col-12 col-md-6">
                    <label class="form-label" for="language">Taal</label>
                    <input id="language" list="voiceLanguages" class="form-control" name="language" value="<?= add_voice_escape($values['language']) ?>" required />
                    <datalist id="voiceLanguages">
                      <option value="Nederlands">nl</option>
                      <option value="Engels">en</option>
                      <option value="Duits">de</option>
                      <option value="Spaans">es</option>
                    </datalist>
                  </div>
                  <div class="col-12 col-md-6">
                    <label class="form-label" for="voice_link">ElevenLabs-link</label>
                    <input id="voice_link" class="form-control" type="url" name="voice_link" value="<?= add_voice_escape($values['voice_link']) ?>" placeholder="https://elevenlabs.io/..." />
                  </div>
                  <div class="col-12">
                    <label class="form-check">
                      <input class="form-check-input" type="checkbox" name="make_default" value="1" <?= $makeDefault ? 'checked' : '' ?> />
                      <span class="form-check-label">Deze stem als standaardstem instellen</span>
                    </label>
                  </div>
                </div>
              </div>
              <div class="card-footer text-end">
                <?php if ($editSlug !== null): ?>
                  <a class="btn" href="./add_voice.php">Annuleren</a>
                <?php endif; ?>
                <button class="btn btn-primary" type="submit">
                  <i class="ti ti-device-floppy me-1"></i>
                  Stem opslaan
                </button>
              </div>
            </form>
          </div>

          <div class="card audio-card mt-3">
            <div class="card-header">
              <h2 class="card-title">Bestaande stemmen</h2>
            </div>
            <div class="table-responsive">
              <table class="table table-vcenter card-table">
                <thead>
                  <tr>
                    <th>Sleutel</th>
                    <th>Naam</th>
                    <th>Taal</th>
                    <th>Taalcode</th>
                    <th>Stem-ID</th>
                    <th class="w-1"></th>
                  </tr>
                </thead>
                <tbody>
                  <?php foreach ($config['voices'] as $slug => $voice): ?>
                    <?php if (is_array($voice)): ?>
                      <tr>
                        <td><code><?= add_voice_escape((string)$slug) ?></code></td>
                        <td><?= add_voice_escape((string)($voice['name'] ?? '')) ?></td>
                        <td><?= add_voice_escape((string)($voice['language'] ?? '')) ?></td>
                        <td><?= add_voice_escape(voice_language_code($voice) ?: "–") ?></td>
                        <td><code><?= add_voice_escape((string)($voice['voice_id'] ?? '')) ?></code></td>
                        <td>
                          <div class="d-flex gap-2">
                            <a class="btn btn-sm" href="./add_voice.php?edit=<?= rawurlencode((string)$slug) ?>">
                              <i class="ti ti-pencil me-1"></i>
                              Aanpassen
                            </a>
                            <form method="post" action="./add_voice.php" onsubmit="return confirm('Weet u zeker dat u deze stem wilt verwijderen?');">
                              <input type="hidden" name="action" value="delete" />
                              <input type="hidden" name="csrf" value="<?= add_voice_escape((string)$_SESSION['add_voice_csrf']) ?>" />
                              <input type="hidden" name="slug" value="<?= add_voice_escape((string)$slug) ?>" />
                              <button class="btn btn-sm btn-outline-danger" type="submit">
                                <i class="ti ti-trash me-1"></i>
                                Verwijderen
                              </button>
                            </form>
                          </div>
                        </td>
                      </tr>
                    <?php endif; ?>
                  <?php endforeach; ?>
                </tbody>
              </table>
            </div>
          </div>
        </main>
      </div>
    </div>
  </div>
</body>
</html>
