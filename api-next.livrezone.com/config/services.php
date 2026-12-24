<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Mailgun, Postmark, AWS and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'postmark' => [
        'key' => env('POSTMARK_API_KEY'),
    ],

    'resend' => [
        'key' => env('RESEND_API_KEY'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

    'google' => [
        'client_id' => env('GOOGLE_CLIENT_ID'),
        'client_secret' => env('GOOGLE_CLIENT_SECRET'),
        'redirect' => env('GOOGLE_REDIRECT_URI'),
    ],

    'telegram' => [
        'enabled' => env('TELEGRAM_ENABLED', false),
        'bot_token' => env('TELEGRAM_BOT_TOKEN'),
        'bot_username' => env('TELEGRAM_BOT_USERNAME'),
        'webhook_secret' => env('TELEGRAM_WEBHOOK_SECRET'),
        'chat_id' => env('TELEGRAM_CHAT_ID'),
    ],

    'whatsapp' => [
        'enabled' => env('WHATSAPP_ENABLED', false),
        'bot_enabled' => env('WHATSAPP_BOT_ENABLED', true),
        'humanize_delay' => env('WHATSAPP_BOT_HUMANIZE_DELAY', true),
        'api_url' => env('WHATSAPP_API_URL'),
        'api_key' => env('WHATSAPP_API_KEY'),
        'instance' => env('WHATSAPP_INSTANCE', 'livrezone'),
        'webhook_secret' => env('WHATSAPP_WEBHOOK_SECRET'),
    ],

    'umami' => [
        'url' => env('UMAMI_URL', 'http://192.168.1.202:3030'),
        'website_id' => env('UMAMI_WEBSITE_ID'),
        'username' => env('UMAMI_USERNAME'),
        'password' => env('UMAMI_PASSWORD'),
    ],

    'book_scraper' => [
        'url' => env('BOOK_SCRAPER_URL', 'http://book-scraper:8000'),
        'token' => env('BOOK_SCRAPER_TOKEN'),
        'timeout' => (int) env('BOOK_SCRAPER_TIMEOUT', 20),
    ],

    'cloudflare' => [
        'zone_id' => env('CLOUDFLARE_ZONE_ID'),
        'api_token' => env('CLOUDFLARE_API_TOKEN'),
        'purge_token' => env('CLOUDFLARE_PURGE_TOKEN'),
    ],

];
