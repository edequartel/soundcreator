<?php
declare(strict_types=1);

function voice_language_code(array $voice): string
{
    $code = strtolower(trim((string)($voice['language_code'] ?? '')));
    if (in_array($code, ['es', 'en', 'de', 'nl'], true)) {
        return $code;
    }

    // Ook stemmen uit oudere configuraties hebben zo direct een taalcode.
    $language = trim((string)($voice['language'] ?? ''));
    $label = preg_split('/[\s_(-]/u', $language, 2)[0] ?? '';
    return match (strtolower(str_replace('Ñ', 'ñ', $label))) {
        'es', 'spaans', 'español', 'espanol', 'spanish', 'castellano' => 'es',
        'en', 'engels', 'english' => 'en',
        'de', 'duits', 'deutsch', 'german' => 'de',
        'nl', 'nederlands', 'dutch', 'vlaams', 'flemish' => 'nl',
        default => '',
    };
}
