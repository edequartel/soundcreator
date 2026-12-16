<?php
declare(strict_types=1);

require __DIR__ . '/auth_guard.php';
require_once __DIR__ . '/voice_language.php';
require __DIR__ . '/config.php';

audiocreator_require_json_auth();

const LOCAL_ELEVENLABS_CONFIG_PATH = '/Users/ericdequartel/Library/Containers/com.eltima.cmd1.mas/Data/.COVolumes/_Bluehost/private/elevenlabs_config.php';

function json_response(array $payload, int $status = 200): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($payload, JSON_UNESCAPED_SLASHES);
    exit;
}

function candidate_config_paths(): array
{
    $paths = [];

    $envPath = getenv('ELEVENLABS_CONFIG_PATH');
    if (is_string($envPath) && trim($envPath) !== '') {
        $paths[] = trim($envPath);
    }

    $serverEnvPath = $_SERVER['ELEVENLABS_CONFIG_PATH'] ?? '';
    if (is_string($serverEnvPath) && trim($serverEnvPath) !== '') {
        $paths[] = trim($serverEnvPath);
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

function resolve_config_path(): string
{
    foreach (candidate_config_paths() as $path) {
        if (is_readable($path)) {
            return $path;
        }
    }

    json_response(['error' => 'De ElevenLabs-configuratie kan niet worden gelezen vanaf het afgeschermde serverpad.'], 500);
}

function load_config(): array
{
    $config = require resolve_config_path();
    if (!is_array($config)) {
        json_response(['error' => 'De ElevenLabs-configuratie moet een lijst teruggeven.'], 500);
    }

    return $config;
}

function require_api_key(array $config): string
{
    $apiKey = trim((string)($config['api_key'] ?? ''));
    if ($apiKey === '' || $apiKey === '?') {
        json_response(['error' => 'De ElevenLabs-API-sleutel ontbreekt in de afgeschermde configuratie.'], 500);
    }

    return $apiKey;
}

function configured_voices(array $config): array
{
    $voices = [];
    foreach (($config['voices'] ?? []) as $slug => $voice) {
        if (!is_array($voice)) {
            continue;
        }
        $voiceId = trim((string)($voice['voice_id'] ?? ''));
        if ($voiceId === '') {
            continue;
        }
        $voices[] = [
            'slug' => (string)$slug,
            'name' => trim((string)($voice['name'] ?? $slug)),
            'voice_id' => $voiceId,
            'language' => trim((string)($voice['language'] ?? '')),
            'language_code' => voice_language_code($voice),
            'voice_link' => trim((string)($voice['voice_link'] ?? '')),
        ];
    }
    return $voices;
}

function allowed_voice_language_code(string $voiceId, array $config): string
{
    foreach (configured_voices($config) as $voice) {
        if (hash_equals($voice['voice_id'], $voiceId)) {
            return $voice['language_code'];
        }
    }

    $defaultVoiceId = trim((string)($config['default_voice_id'] ?? ''));
    if ($defaultVoiceId !== '' && hash_equals($defaultVoiceId, $voiceId)) {
        return '';
    }

    json_response(['error' => 'Deze stem is niet toegestaan volgens de afgeschermde configuratie.'], 400);
}

function request_json(): array
{
    $raw = file_get_contents('php://input');
    $data = json_decode($raw !== false ? $raw : '', true);
    if (!is_array($data)) {
        json_response(['error' => 'Er werd JSON-inhoud verwacht.'], 400);
    }
    return $data;
}

function elevenlabs_request(string $url, array $headers, ?string $body = null): array
{
    $timeout = $body === null ? 8 : 60;
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_HTTPHEADER => $headers,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_HEADER => true,
            CURLOPT_TIMEOUT => $timeout,
        ]);
        if ($body !== null) {
            curl_setopt($ch, CURLOPT_POSTFIELDS, $body);
        }
        $response = curl_exec($ch);
        if ($response === false) {
            $error = curl_error($ch);
            json_response(['error' => 'Het verzoek aan ElevenLabs is mislukt.', 'details' => $error], 502);
        }
        $status = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        $headerSize = (int)curl_getinfo($ch, CURLINFO_HEADER_SIZE);
        return [
            'status' => $status,
            'body' => substr((string)$response, $headerSize),
        ];
    }

    $options = [
        'method' => $body === null ? 'GET' : 'POST',
        'header' => implode("\r\n", $headers),
        'timeout' => $timeout,
        'ignore_errors' => true,
    ];
    if ($body !== null) {
        $options['content'] = $body;
    }
    $context = stream_context_create(['http' => $options]);
    $response = file_get_contents($url, false, $context);
    $status = 0;
    foreach (($http_response_header ?? []) as $header) {
        if (preg_match('/^HTTP\/\S+\s+(\d+)/', $header, $m)) {
            $status = (int)$m[1];
            break;
        }
    }
    return [
        'status' => $status,
        'body' => $response !== false ? $response : '',
    ];
}

$isDeveloper = audiocreator_is_developer();
$getModels = $_SERVER['REQUEST_METHOD'] === 'GET' && ($_GET['action'] ?? '') === 'models';
if ($getModels && !$isDeveloper) {
    json_response(['error' => 'Ontwikkelaarstoegang vereist.'], 403);
}

$config = load_config();

if ($_SERVER['REQUEST_METHOD'] === 'GET' && ($_GET['action'] ?? '') === 'voices') {
    json_response([
        'default_voice_id' => trim((string)($config['default_voice_id'] ?? '')),
        'voices' => configured_voices($config),
    ]);
}

if ($getModels) {
    session_write_close();
    $response = elevenlabs_request('https://api.elevenlabs.io/v1/models', [
        'Accept: application/json',
        'xi-api-key: ' . require_api_key($config),
    ]);
    $catalog = json_decode($response['body'], true);
    if ($response['status'] !== 200 || !is_array($catalog) || !array_is_list($catalog)) {
        json_response(['error' => 'De ElevenLabs-modellen konden niet worden opgehaald.'], 502);
    }

    $models = [];
    foreach ($catalog as $model) {
        if (($model['can_do_text_to_speech'] ?? false) !== true || empty($model['model_id'])) {
            continue;
        }
        $models[] = [
            'id' => $model['model_id'],
            'name' => ($model['name'] ?? '') ?: $model['model_id'],
        ];
    }
    json_response(['models' => $models]);
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    json_response(['error' => 'Gebruik POST voor tekst-naar-spraak.'], 405);
}

$apiKey = require_api_key($config);
$payload = request_json();
$text = trim((string)($payload['text'] ?? ''));
$voiceId = trim((string)($payload['voiceId'] ?? $payload['voice_id'] ?? $config['default_voice_id'] ?? ''));
$modelId = DEFAULT_ELEVENLABS_MODEL_ID;
if ($isDeveloper) {
    $modelId = trim((string)($payload['modelId'] ?? $payload['model_id'] ?? '')) ?: $modelId;
}
$outputFormat = trim((string)($payload['outputFormat'] ?? $payload['output_format'] ?? 'mp3_44100_128'));

if ($text === '') {
    json_response(['error' => 'Tekst is verplicht.'], 400);
}
$textLength = function_exists('mb_strlen') ? mb_strlen($text, 'UTF-8') : strlen($text);
if ($textLength > 5000) {
    json_response(['error' => 'De tekst is te lang. Het maximum is 5000 tekens.'], 400);
}
if ($voiceId === '') {
    json_response(['error' => 'Een stem-ID is verplicht.'], 400);
}

$languageCode = allowed_voice_language_code($voiceId, $config);

$elevenlabsPayload = [
    'text' => $text,
    'model_id' => $modelId,
];
if ($languageCode !== '' && $modelId !== 'eleven_multilingual_v2') {
    $elevenlabsPayload['language_code'] = $languageCode;
}
if (isset($payload['voice_settings']) && is_array($payload['voice_settings'])) {
    $elevenlabsPayload['voice_settings'] = $payload['voice_settings'];
}

$url = sprintf(
    'https://api.elevenlabs.io/v1/text-to-speech/%s?output_format=%s',
    rawurlencode($voiceId),
    rawurlencode($outputFormat)
);
$body = json_encode($elevenlabsPayload, JSON_UNESCAPED_SLASHES);
if ($body === false) {
    json_response(['error' => 'De gegevens voor ElevenLabs konden niet worden gecodeerd.'], 500);
}

$response = elevenlabs_request($url, [
    'Accept: audio/mpeg',
    'Content-Type: application/json',
    'xi-api-key: ' . $apiKey,
], $body);

if ($response['status'] < 200 || $response['status'] >= 300) {
    json_response([
        'error' => 'Het verzoek aan de ElevenLabs-API is mislukt.',
        'status' => $response['status'],
        'details' => trim((string)$response['body']),
    ], 502);
}

header('Content-Type: audio/mpeg');
header('Cache-Control: no-store');
echo $response['body'];
