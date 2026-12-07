<?php

use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Route;

Route::get('/{any?}', function (?string $any = null) {
    $distDir = realpath(base_path('dist'));

    if ($distDir && $any) {
        $requestedFile = realpath($distDir . DIRECTORY_SEPARATOR . ltrim($any, '/'));
        if ($requestedFile && str_starts_with($requestedFile, $distDir) && is_file($requestedFile)) {
            $ext = strtolower(pathinfo($requestedFile, PATHINFO_EXTENSION));
            $mimeTypes = [
                'js' => 'application/javascript',
                'mjs' => 'application/javascript',
                'css' => 'text/css',
                'svg' => 'image/svg+xml',
                'png' => 'image/png',
                'jpg' => 'image/jpeg',
                'jpeg' => 'image/jpeg',
                'webp' => 'image/webp',
                'ico' => 'image/x-icon',
                'json' => 'application/json',
                'woff' => 'font/woff',
                'woff2' => 'font/woff2',
            ];
            $headers = isset($mimeTypes[$ext]) ? ['Content-Type' => $mimeTypes[$ext]] : [];
            return response()->file($requestedFile, $headers);
        }
    }

    $distIndex = base_path('dist/index.html');
    if (File::exists($distIndex)) {
        return response(File::get($distIndex), 200)->header('Content-Type', 'text/html');
    }

    return response()->json([
        'app' => 'SELARAS Laravel Backend',
        'message' => 'Backend API aktif di /api/*. Jalankan "npx vite" untuk mode pengembangan frontend Vite atau "npx vite build" untuk menyajikan SPA dari dist/.',
    ]);
})->where('any', '^(?!api).*$');