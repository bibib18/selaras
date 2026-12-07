<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class RequireRoles
{
    public function handle(Request $request, Closure $next, string ...$roles): Response
    {
        $user = $request->attributes->get('auth_user');
        if (!$user) {
            return response()->json(['error' => 'Autentikasi diperlukan.'], 401);
        }

        if (!in_array($user['role'] ?? '', $roles, true)) {
            return response()->json(['error' => 'Akses ditolak. Anda tidak memiliki kewenangan untuk aksi ini.'], 403);
        }

        return $next($request);
    }
}
