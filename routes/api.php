<?php

use App\Http\Controllers\Api\AuthPublicController;
use App\Http\Controllers\Api\BppdController;
use App\Http\Controllers\Api\DashboardController;
use App\Http\Controllers\Api\DonorController;
use App\Http\Controllers\Api\NotificationReportAdminAiController;
use App\Http\Controllers\Api\PmiController;
use App\Http\Controllers\Api\TraceabilityLogisticsController;
use Illuminate\Support\Facades\Route;

// Healthcheck
Route::get('/health', [AuthPublicController::class, 'health']);

// Auth & Public
Route::post('/auth/login', [AuthPublicController::class, 'login']);
Route::post('/auth/register-pendonor', [AuthPublicController::class, 'registerPendonor']);
Route::get('/public/landing', [AuthPublicController::class, 'publicLanding']);
Route::get('/public/news', [AuthPublicController::class, 'publicNews']);
Route::get('/public/news/{slug}', [AuthPublicController::class, 'publicNewsDetail']);
Route::get('/public/edukasi', [AuthPublicController::class, 'publicEdukasi']);
Route::get('/public/komunitas', [AuthPublicController::class, 'publicKomunitas']);
Route::get('/public/pmi-units', [AuthPublicController::class, 'publicPmiUnits']);

// External Payment Webhook & IoT Cold Chain (custom auth)
Route::post('/bppd/webhook', [BppdController::class, 'webhook']);
Route::post('/cold-chain/readings', [TraceabilityLogisticsController::class, 'recordColdChainReading'])
    ->middleware('selaras.auth:optional');

// Authenticated routes
Route::middleware('selaras.auth')->group(function () {
    Route::get('/auth/me', [AuthPublicController::class, 'me']);
    Route::put('/auth/profile', [AuthPublicController::class, 'updateProfile']);
    Route::put('/auth/password', [AuthPublicController::class, 'updatePassword']);

    Route::get('/dashboard', [DashboardController::class, 'index']);

    // Pendonor
    Route::middleware('selaras.role:pendonor')->prefix('donor')->group(function () {
        Route::get('/profile', [DonorController::class, 'getProfile']);
        Route::put('/profile', [DonorController::class, 'updateProfile']);
        Route::get('/events', [DonorController::class, 'listEvents']);
        Route::post('/events/{id}/register', [DonorController::class, 'registerEvent']);
        Route::post('/registrations/{id}/cancel', [DonorController::class, 'cancelRegistration']);
        Route::get('/histories', [DonorController::class, 'histories']);
    });

    // PMI / UTD & Admin
    Route::middleware('selaras.role:petugas,admin')->group(function () {
        Route::get('/pmi/events', [PmiController::class, 'listEvents']);
        Route::post('/pmi/events', [PmiController::class, 'createEvent']);
        Route::patch('/pmi/events/{id}/status', [PmiController::class, 'updateEventStatus']);
        Route::get('/pmi/registrations', [PmiController::class, 'listRegistrations']);
        Route::post('/pmi/checkin', [PmiController::class, 'checkin']);
        Route::post('/pmi/wawancara/{registrationId}', [PmiController::class, 'wawancara']);
        Route::post('/pmi/aftap/{registrationId}', [PmiController::class, 'aftap']);
        Route::get('/pmi/donors', [PmiController::class, 'listDonors']);
        Route::get('/pmi/news', [PmiController::class, 'listNews']);
        Route::post('/pmi/news', [PmiController::class, 'createNews']);

        Route::post('/blood-bags/{id}/lab-test', [PmiController::class, 'labTest']);
        Route::post('/blood-bags/{id}/process', [PmiController::class, 'processBag']);
        Route::post('/inventory/adjust', [PmiController::class, 'adjustInventory']);
        Route::put('/inventory/minimum', [PmiController::class, 'updateMinimumStock']);

        Route::post('/requests/{id}/review', [TraceabilityLogisticsController::class, 'reviewRequest']);
        Route::post('/distributions/{id}/dispatch', [TraceabilityLogisticsController::class, 'dispatchDistribution']);

        Route::post('/bppd/tariffs', [BppdController::class, 'createTariff']);
        Route::put('/bppd/tariffs/{id}', [BppdController::class, 'updateTariff']);

        Route::get('/admin/organizations', [NotificationReportAdminAiController::class, 'adminOrganizations']);
    });

    // Inventory & Traceability & Cold Chain
    Route::get('/inventory', [PmiController::class, 'inventory']);
    Route::get('/traceability/bags', [TraceabilityLogisticsController::class, 'listBags']);
    Route::get('/traceability/lookup/{code}', [TraceabilityLogisticsController::class, 'lookup'])->where('code', '.*');
    Route::get('/cold-chain/locations', [TraceabilityLogisticsController::class, 'coldChainLocations']);
    Route::get('/cold-chain', [TraceabilityLogisticsController::class, 'coldChainLogs']);

    // Blood Requests & Distributions
    Route::get('/requests', [TraceabilityLogisticsController::class, 'listRequests']);
    Route::post('/requests', [TraceabilityLogisticsController::class, 'createRequest'])->middleware('selaras.role:rumah_sakit,admin');
    Route::post('/requests/{id}/cancel', [TraceabilityLogisticsController::class, 'cancelRequest'])->middleware('selaras.role:rumah_sakit,admin');
    Route::get('/distributions', [TraceabilityLogisticsController::class, 'listDistributions']);
    Route::post('/distributions/{id}/receive', [TraceabilityLogisticsController::class, 'receiveDistribution'])->middleware('selaras.role:rumah_sakit,admin');
    Route::post('/blood-bags/{id}/use', [TraceabilityLogisticsController::class, 'useBag'])->middleware('selaras.role:rumah_sakit,admin');

    // BPPD
    Route::get('/bppd/tariffs', [BppdController::class, 'listTariffs']);
    Route::get('/bppd/invoices', [BppdController::class, 'listInvoices']);
    Route::post('/bppd/invoices/{id}/pay', [BppdController::class, 'payInvoice'])->middleware('selaras.role:rumah_sakit,petugas,admin');
    Route::post('/bppd/simulate-webhook', [BppdController::class, 'simulateWebhook'])->middleware('selaras.role:rumah_sakit,petugas,admin');

    // Notifications
    Route::get('/notifications', [NotificationReportAdminAiController::class, 'listNotifications']);
    Route::patch('/notifications/{id}/read', [NotificationReportAdminAiController::class, 'readNotification']);
    Route::post('/notifications/read-all', [NotificationReportAdminAiController::class, 'readAllNotifications']);

    // Reports
    Route::middleware('selaras.role:admin,petugas,rumah_sakit')->group(function () {
        Route::get('/reports/operational', [NotificationReportAdminAiController::class, 'operationalReport']);
        Route::get('/reports/financial', [NotificationReportAdminAiController::class, 'financialReport']);
        Route::get('/ai/analytics-data', [NotificationReportAdminAiController::class, 'aiAnalyticsData']);
        Route::post('/ai/analyze', [NotificationReportAdminAiController::class, 'aiAnalyze']);
    });

    // Admin only
    Route::middleware('selaras.role:admin')->prefix('admin')->group(function () {
        Route::get('/users', [NotificationReportAdminAiController::class, 'adminUsers']);
        Route::post('/users', [NotificationReportAdminAiController::class, 'adminCreateUser']);
        Route::patch('/users/{id}/toggle', [NotificationReportAdminAiController::class, 'adminToggleUser']);
        Route::post('/pmi-units', [NotificationReportAdminAiController::class, 'adminCreatePmiUnit']);
        Route::post('/hospitals', [NotificationReportAdminAiController::class, 'adminCreateHospital']);
        Route::get('/audit-logs', [NotificationReportAdminAiController::class, 'adminAuditLogs']);
        Route::get('/settings', [NotificationReportAdminAiController::class, 'adminSettings']);
        Route::put('/settings', [NotificationReportAdminAiController::class, 'adminUpdateSetting']);
    });

    // AI Chat
    Route::get('/ai/conversations', [NotificationReportAdminAiController::class, 'aiConversations']);
    Route::post('/ai/chat', [NotificationReportAdminAiController::class, 'aiChat']);
});
