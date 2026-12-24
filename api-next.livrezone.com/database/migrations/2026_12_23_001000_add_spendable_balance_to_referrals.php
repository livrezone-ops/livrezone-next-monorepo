<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('profiles', function (Blueprint $table) {
            // Parrainages déjà échangés contre une récompense.
            // Solde disponible = referral_signups_count - referral_signups_spent.
            $table->unsignedInteger('referral_signups_spent')->default(0)->after('referral_signups_count');
        });

        Schema::table('referral_reward_grants', function (Blueprint $table) {
            // Nombre de parrainages consommés lors de l'échange (recrédité si annulé avant usage).
            $table->unsignedInteger('signups_spent')->default(0)->after('signup_id');
        });
    }

    public function down(): void
    {
        Schema::table('referral_reward_grants', function (Blueprint $table) {
            $table->dropColumn('signups_spent');
        });

        Schema::table('profiles', function (Blueprint $table) {
            $table->dropColumn('referral_signups_spent');
        });
    }
};
