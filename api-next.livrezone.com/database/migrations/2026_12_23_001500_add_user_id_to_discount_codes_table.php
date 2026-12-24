<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('discount_codes', function (Blueprint $table) {
            // Coupon nominatif (ex. récompense parrainage) : null = code public ouvert à tous.
            // cascadeOnDelete : si le propriétaire supprime son compte, son coupon privé
            // ne doit jamais redevenir un coupon public (contrairement à nullOnDelete).
            $table->foreignId('user_id')
                ->nullable()
                ->after('subscription_type')
                ->constrained('users')
                ->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('discount_codes', function (Blueprint $table) {
            $table->dropConstrainedForeignId('user_id');
        });
    }
};
