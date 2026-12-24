<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('discount_codes', function (Blueprint $table) {
            // Restriction optionnelle sur la période d'abonnement ('monthly' | 'yearly').
            // null = valable sur toutes les périodes (comportement historique).
            $table->string('period', 16)->nullable()->after('value');
        });
    }

    public function down(): void
    {
        Schema::table('discount_codes', function (Blueprint $table) {
            $table->dropColumn('period');
        });
    }
};
