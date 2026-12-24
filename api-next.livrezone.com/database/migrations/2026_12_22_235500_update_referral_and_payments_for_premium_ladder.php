<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (DB::connection()->getDriverName() === 'sqlite') {
            Schema::table('payments', function (Blueprint $table) {
                $table->string('period', 32)->nullable()->change();
            });
            Schema::table('referral_rewards', function (Blueprint $table) {
                $table->string('reward_type', 32)->change();
            });
        } else {
            // Ajout de la période 'semiannual' (6 mois) sur les paiements.
            DB::statement("ALTER TABLE payments MODIFY COLUMN period ENUM('monthly','semiannual','yearly') NULL");

            // Ajout du type de récompense 'premium_days' sur les paliers de parrainage.
            DB::statement("ALTER TABLE referral_rewards MODIFY COLUMN reward_type ENUM('pro_days','premium_days','percent_discount','coupon','ebook','premium_ebook','physical_book','gift') NOT NULL");
        }

        // Restriction optionnelle d'un coupon à un plan ('pro' | 'premium', null = tous plans).
        Schema::table('discount_codes', function (Blueprint $table) {
            $table->string('subscription_type', 16)->nullable()->after('period');
        });
    }

    public function down(): void
    {
        Schema::table('discount_codes', function (Blueprint $table) {
            $table->dropColumn('subscription_type');
        });

        if (DB::connection()->getDriverName() === 'sqlite') {
            Schema::table('referral_rewards', function (Blueprint $table) {
                $table->enum('reward_type', ['pro_days', 'percent_discount', 'coupon', 'ebook', 'premium_ebook', 'physical_book', 'gift'])->change();
            });
            Schema::table('payments', function (Blueprint $table) {
                $table->enum('period', ['monthly', 'yearly'])->nullable()->change();
            });
        } else {
            DB::statement("ALTER TABLE referral_rewards MODIFY COLUMN reward_type ENUM('pro_days','percent_discount','coupon','ebook','premium_ebook','physical_book','gift') NOT NULL");
            DB::statement("ALTER TABLE payments MODIFY COLUMN period ENUM('monthly','yearly') NULL");
        }
    }
};
