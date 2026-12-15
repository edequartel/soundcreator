<?php
declare(strict_types=1);

require __DIR__ . '/auth_guard.php';
require __DIR__ . '/config.php';

$loginError = '';
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $action = (string)($_POST['action'] ?? 'login');
    if ($action === 'logout') {
        audiocreator_logout();
    } elseif (audiocreator_login((string)($_POST['password'] ?? ''))) {
        header('Location: ' . strtok((string)($_SERVER['REQUEST_URI'] ?? 'index.php'), '?'));
        exit;
    } else {
        $loginError = 'Onjuist wachtwoord.';
    }
}

$isAuthenticated = audiocreator_is_authenticated();
$isDeveloper = audiocreator_is_developer();
?>
<!doctype html>
<html lang="nl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Sound Creator</title>
  <link rel="stylesheet" href="./tabler/core/dist/css/tabler.min.css" />
  <link rel="stylesheet" href="./tabler/icons-webfont/dist/tabler-icons.min.css" />
  <link rel="stylesheet" href="./elevenlabs-howler.css?v=<?= (int)filemtime(__DIR__ . '/elevenlabs-howler.css') ?>" />
</head>
<body>
<?php if (!$isAuthenticated): ?>
  <div class="page page-center">
    <div class="container-tight py-4">
      <form class="card card-md" method="post" autocomplete="off">
        <input type="hidden" name="action" value="login" />
        <div class="card-body">
          <div class="text-center mb-4">
            <span class="avatar avatar-lg bg-primary-lt">
              <i class="ti ti-wave-sine"></i>
            </span>
          </div>
          <h1 class="h2 text-center mb-4">Sound Creator</h1>
          <?php if ($loginError !== ''): ?>
            <div class="alert alert-danger" role="alert"><?= htmlspecialchars($loginError, ENT_QUOTES, 'UTF-8') ?></div>
          <?php endif; ?>
          <div class="mb-3">
            <label class="form-label" for="password">Toegangscode</label>
            <input id="password" class="form-control" type="password" name="password" autofocus required />
          </div>
          <button class="btn btn-primary w-100" type="submit">Openen</button>
        </div>
      </form>
    </div>
  </div>
<?php else: ?>
  <div class="page">
    <header class="navbar navbar-expand-md d-print-none">
      <div class="container-xl">
        <div class="navbar-brand navbar-brand-autodark">
          <span class="avatar avatar-sm bg-primary-lt me-2">
            <i class="ti ti-wave-sine"></i>
          </span>
          Sound Creator
        </div>
        <div class="ms-auto d-flex gap-2">
          <button id="btnSoundHelp" type="button" class="btn btn-icon" aria-label="Help: sounds genereren" aria-controls="soundHelpModal">
            <i class="ti ti-help-circle"></i>
          </button>
          <a class="btn" href="./instructions.php">
            <i class="ti ti-book-2 me-1"></i>
            Instructies
          </a>
          <?php if ($isDeveloper): ?>
            <button id="btnGitPull" type="button" class="btn">
              <i class="ti ti-git-pull-request me-1"></i>
              <span id="btnGitPullLabel">Bijwerken</span>
            </button>
          <?php endif; ?>
          <form method="post">
            <input type="hidden" name="action" value="logout" />
            <button type="submit" class="btn btn-icon" aria-label="Uitloggen">
              <i class="ti ti-logout"></i>
            </button>
          </form>
        </div>
      </div>
    </header>

    <div class="page-wrapper">
      <div class="page-body">
        <main class="container-xl">
          <div class="card audio-card">
            <div class="card-body">
              <div class="row g-3">
                <div class="col-12 <?= $isDeveloper ? 'col-lg-5' : 'col-md-8' ?>">
                  <label class="form-label" for="voiceId">Stem</label>
                  <div class="input-group">
                    <select id="voiceId" class="form-select">
                      <option value="">Stemmen laden...</option>
                    </select>
                    <button id="btnVoiceInfo" type="button" class="btn" disabled>
                      <i class="ti ti-info-circle me-1"></i>
                      Informatie
                    </button>
                    <?php if ($isDeveloper): ?>
                      <a class="btn" href="./add_voice.php">
                        <i class="ti ti-settings me-1"></i>
                        Stemmen beheren
                      </a>
                    <?php endif; ?>
                  </div>
                </div>

                <?php if ($isDeveloper): ?>
                  <div class="col-12 col-lg-4">
                    <label class="form-label" for="modelId">ElevenLabs-model</label>
                    <select id="modelId" class="form-select" aria-describedby="modelListStatus">
                      <option value="<?= DEFAULT_ELEVENLABS_MODEL_ID ?>">Eleven v4 (aanbevolen voor audiotags)</option>
                      <option value="eleven_v4_turbo">Eleven v4 Turbo (audiotags)</option>
                      <option value="eleven_v3">Eleven v3 (audiotags)</option>
                      <option value="eleven_multilingual_v2">Eleven Multilingual v2</option>
                      <option value="eleven_flash_v2_5">Eleven Flash v2.5</option>
                      <option value="eleven_turbo_v2_5">Eleven Turbo v2.5</option>
                    </select>
                    <div id="modelListStatus" class="form-hint" role="status"></div>
                  </div>
                <?php endif; ?>

                <div class="col-12 <?= $isDeveloper ? 'col-lg-3' : 'col-md-4' ?>">
                  <label class="form-label" for="mergeGapMs">Pauze tussen fragmenten</label>
                  <div class="input-group">
                    <input id="mergeGapMs" class="form-control" type="number" min="0" max="5000" step="50" value="500" />
                    <span class="input-group-text">ms</span>
                  </div>
                </div>

                <div class="col-12">
                  <div class="d-flex flex-wrap justify-content-between align-items-baseline gap-2">
                    <label class="form-label" for="text">Tekst</label>
                    <a href="./instructions.php?gids=audiotags" target="_blank" rel="noopener">Audiotags en voorbeeldsprookje <span class="visually-hidden">(opent in een nieuw tabblad)</span></a>
                  </div>
                  <textarea id="text" class="form-control audio-textarea" rows="8" data-default-model-id="<?= DEFAULT_ELEVENLABS_MODEL_ID ?>" placeholder="Typ de tekst die uitgesproken moet worden..."></textarea>
                </div>

                <div class="col-12">
                  <div class="audio-toolbar">
                    <div class="audio-edit-actions">
                      <button id="clearTextBtn" class="btn" type="button" aria-keyshortcuts="Alt+W">
                        <i class="ti ti-eraser me-1"></i>
                        Tekst wissen
                        <kbd class="audio-shortcut ms-2" aria-hidden="true">Alt+W</kbd>
                      </button>
                      <button id="btnAppendHashPerLine" class="btn" type="button" aria-label="# achter elke regel">
                        <i class="ti ti-hash me-1" aria-hidden="true"></i>
                        achter elke regel
                      </button>
                      <button id="btnToggleLog" class="btn btn-icon" type="button" title="Logboek tonen" aria-label="Logboek tonen" aria-controls="logPanel" aria-expanded="false">
                        <i class="ti ti-terminal-2"></i>
                      </button>
                    </div>

                    <div class="btn-list audio-actions">
                      <button id="btnProduceMergedJwt" class="btn btn-primary" type="button" aria-keyshortcuts="Alt+M">
                        <i class="ti ti-player-record-filled me-1" aria-hidden="true"></i>
                        <span class="audio-button-label">
                          <span id="produceAudioLabel">Maken</span>
                          <kbd class="audio-shortcut" aria-hidden="true">Alt+M</kbd>
                        </span>
                      </button>
                      <button id="btnPlayMerged" class="btn" type="button" aria-keyshortcuts="Alt+A">
                        <i class="ti ti-player-play me-1" aria-hidden="true"></i>
                        <span class="audio-button-label">
                          <span id="playAudioLabel">Afspelen</span>
                          <kbd class="audio-shortcut" aria-hidden="true">Alt+A</kbd>
                        </span>
                      </button>
                      <button id="btnDownloadMergedFile" class="btn" type="button">
                        <i class="ti ti-download me-1"></i>
                        Downloaden
                      </button>
                    </div>
                  </div>
                  <div id="produceAudioStatus" class="visually-hidden" role="status"></div>
                </div>

                <div class="col-12">
                  <div class="audio-download-options">
                    <div class="audio-filename-option">
                      <label class="form-check audio-option-check">
                        <input id="chkUseCustomDownloadFilename" class="form-check-input" type="checkbox" />
                        <span class="form-check-label">Eigen bestandsnaam</span>
                      </label>
                      <input id="customDownloadFilename" class="form-control" type="text" aria-label="Bestandsnaam voor MP3-download" placeholder="Bijvoorbeeld: mijn-audio.mp3" disabled />
                    </div>
                    <div class="audio-numbering-option">
                      <label class="form-check audio-option-check">
                        <input id="chkIndexFilenames" class="form-check-input" type="checkbox" />
                        <span class="form-check-label">Bestanden nummeren <span class="text-secondary">(0001_, 0002_, 0003_)</span></span>
                      </label>
                      <div class="d-flex align-items-center gap-2">
                        <label for="downloadStartNumber">Startnummer</label>
                        <input id="downloadStartNumber" class="form-control form-control-sm w-auto" type="number" min="1" max="9999" step="1" value="0001" required disabled />
                      </div>
                    </div>
                    <div class="audio-export-actions">
                      <button id="btnDownloadSplitFiles" class="btn" type="button">
                        <i class="ti ti-files me-1" aria-hidden="true"></i>
                        Losse MP3's downloaden
                      </button>
                      <button id="btnDownloadSplitZip" class="btn" type="button">
                        <i class="ti ti-file-zip me-1" aria-hidden="true"></i>
                        ZIP downloaden
                      </button>
                    </div>
                  </div>
                </div>

                <div id="logPanel" class="col-12" hidden>
                  <div class="card bg-dark-lt">
                    <div class="card-header py-2">
                      <h3 class="card-title">
                        <i class="ti ti-terminal-2 me-2"></i>
                        Logboek
                      </h3>
                      <div class="card-actions">
                        <button id="btnCopyLog" class="btn btn-sm" type="button">
                          <i class="ti ti-copy me-1"></i>
                          <span id="btnCopyLogLabel">Kopiëren</span>
                        </button>
                        <button id="btnClearLog" class="btn btn-sm" type="button">
                          <i class="ti ti-trash me-1"></i>
                          Wissen
                        </button>
                      </div>
                    </div>
                    <div class="card-body p-0">
                      <pre id="log" class="audio-log" aria-live="polite"></pre>
                    </div>
                  </div>
                </div>

              </div>
            </div>
          </div>
        </main>
      </div>

      <footer class="footer d-print-none">
        <div class="container-xl">
          <div class="bartimeus-footer">
            <a class="bartimeus-footer-text" href="https://www.bartimeus.nl/" target="_blank" rel="noopener noreferrer">
              Dit is een Bartiméus Onderwijs Innovatie
            </a>
            <a class="bartimeus-footer-logo" href="https://www.bartimeus.nl/" target="_blank" rel="noopener noreferrer">
              <img
                class="bartimeus-footer-image"
                src="https://www.tastenbraille.com/braillestudio-data/assets/bartimeus.png"
                alt="Bartimeus"
              />
            </a>
          </div>
        </div>
      </footer>
    </div>
  </div>

  <dialog class="voice-info-dialog" id="voiceInfoModal" aria-labelledby="voiceInfoTitle">
    <div class="modal-content">
      <form method="dialog">
        <div class="modal-header">
          <h2 class="modal-title" id="voiceInfoTitle">Steminformatie</h2>
          <button type="submit" class="btn-close" aria-label="Sluiten"></button>
        </div>
        <div class="modal-body">
          <dl class="row mb-0">
            <dt class="col-4">Naam</dt>
            <dd class="col-8" id="voiceInfoName">-</dd>
            <dt class="col-4">Taal</dt>
            <dd class="col-8" id="voiceInfoLanguage">-</dd>
            <dt class="col-4">Stem-ID</dt>
            <dd class="col-8"><code id="voiceInfoId">-</code></dd>
          </dl>
        </div>
        <div class="modal-footer">
          <a id="voiceInfoLink" class="btn" href="#" target="_blank" rel="noreferrer" hidden>
            <i class="ti ti-external-link me-1"></i>
            Stem openen in ElevenLabs
          </a>
          <button type="submit" class="btn btn-primary">Sluiten</button>
        </div>
      </form>
    </div>
  </dialog>

  <dialog class="voice-info-dialog sound-help-dialog" id="soundHelpModal" aria-labelledby="soundHelpTitle">
    <div class="modal-content">
      <form method="dialog">
        <div class="modal-header">
          <h2 class="modal-title" id="soundHelpTitle">Sounds genereren</h2>
          <button type="submit" class="btn-close" aria-label="Sluiten"></button>
        </div>
        <div class="modal-body">
          <ol class="sound-help-steps">
            <li>Kies bovenaan de stem waarmee de tekst moet worden uitgesproken.</li>
            <li>Typ of plak de tekst in het tekstvak. Gebruik korte alinea's voor een natuurlijker resultaat.</li>
            <li>Klik op <strong>Maken</strong> en wacht tot de audio klaar is.</li>
            <li>Gebruik <strong>Afspelen</strong> om het resultaat te controleren.</li>
            <li>Klik op <strong>Downloaden</strong> om het gemaakte MP3-bestand op te slaan.</li>
          </ol>
          <h3 class="h4">Sneltoetsen</h3>
          <ul>
            <li><kbd>Alt</kbd> + <kbd>M</kbd> · Maken</li>
            <li><kbd>Alt</kbd> + <kbd>A</kbd> · Afspelen of pauzeren</li>
            <li><kbd>Alt</kbd> + <kbd>W</kbd> · Tekst wissen</li>
          </ul>
          <p>Gebruik op een Mac de Option-toets als Alt.</p>
          <p class="text-secondary mb-0">Werkt er iets niet? Controleer of er tekst is ingevuld en of er een stem geselecteerd is.</p>
        </div>
        <div class="modal-footer">
          <button type="submit" class="btn btn-primary">Begrepen</button>
        </div>
      </form>
    </div>
  </dialog>

<?php endif; ?>

  <script src="https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/howler@2.2.4/dist/howler.min.js"></script>
  <script src="./tabler/core/dist/js/tabler.min.js"></script>
<?php if ($isAuthenticated): ?>
  <script src="./ffmpeg/ffmpeg-core.js?v=<?= (int)filemtime(__DIR__ . '/ffmpeg/ffmpeg-core.js') ?>"></script>
  <script src="./elevenlabs-howler.js?v=<?= (int)filemtime(__DIR__ . '/elevenlabs-howler.js') ?>"></script>
<?php endif; ?>
</body>
</html>
