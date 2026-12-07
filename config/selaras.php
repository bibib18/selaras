<?php

return [
    'session_secret' => env('SESSION_SECRET', 'selaras-local-session-secret-change-in-prod'),
    'gemini_api_key' => env('GEMINI_API_KEY', ''),
    'gemini_model' => env('GEMINI_MODEL', 'gemini-4-hydrogen'),
    'payment_provider' => env('PAYMENT_PROVIDER', 'static'),
    'payment_webhook_secret' => env('PAYMENT_WEBHOOK_SECRET', env('MIDTRANS_SERVER_KEY', env('XENDIT_CALLBACK_TOKEN', 'selaras-local-webhook-secret'))),
    'cold_chain_iot_api_key' => env('COLD_CHAIN_IOT_API_KEY', ''),
];
