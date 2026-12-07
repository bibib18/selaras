<?php

namespace App\Http\Middleware;

use App\Services\AuthService;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class SelarasAuthenticate
{
    public function __construct(private AuthService $authService)
    {
    }

    public function handle(Request $request, Closure $next, string $mode = 'required'): Response
    {
        $authHeader = $request->header('Authorization', '');
        $user = null;

        if (str_starts_with($authHeader, 'Bearer ')) {
            $token = trim(substr($authHeader, 7));
            $verified = $this->authService->verifyAuthToken($token);
            if ($verified) {
                $user = $this->authService->loadAuthUser((int) $verified['uid']);
            }
        }

        if ($mode === 'optional') {
            if ($user) {
                $request->attributes->set('auth_user', $user);
            }
            return $next($request);
        }

        if (!str_starts_with($authHeader, 'Bearer ')) {
            return response()->json(['error' => 'Autentikasi diperlukan. Silakan login terlebih dahulu.'], 401);
        }

        if (!$user) {
            return response()->json(['error' => 'Sesi tidak valid atau akun tidak ditemukan.'], 401);
        }

        $request->attributes->set('auth_user', $user);
        return $next($request);
    }
}
