<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Arrondit les prix existants des annonces à l'entier le plus proche puis
     * convertit les colonnes prix en entiers non signés (plus aucune décimale).
     */
    public function up(): void
    {
        DB::statement(
            'UPDATE listings
             SET price = ROUND(price),
                 discount_price = CASE WHEN discount_price IS NOT NULL THEN ROUND(discount_price) ELSE NULL END,
                 pack_price = CASE WHEN pack_price IS NOT NULL THEN ROUND(pack_price) ELSE NULL END,
                 pack_discount_price = CASE WHEN pack_discount_price IS NOT NULL THEN ROUND(pack_discount_price) ELSE NULL END'
        );

        DB::statement(
            'UPDATE listings
             SET discount_price = CASE WHEN price > 0 THEN price - 1 ELSE NULL END
             WHERE discount_price IS NOT NULL AND discount_price >= price'
        );

        DB::statement(
            'UPDATE listings
             SET pack_discount_price = CASE WHEN pack_price > 0 THEN pack_price - 1 ELSE NULL END
             WHERE pack_price IS NOT NULL AND pack_discount_price IS NOT NULL AND pack_discount_price >= pack_price'
        );

        if (DB::getDriverName() === 'sqlite') {
            return;
        }

        if (Schema::hasIndex('listings', 'listings_status_effective_price_index')) {
            Schema::table('listings', function (Blueprint $table) {
                $table->dropIndex('listings_status_effective_price_index');
            });
        }

        if (Schema::hasColumn('listings', 'effective_price')) {
            Schema::table('listings', function (Blueprint $table) {
                $table->dropColumn('effective_price');
            });
        }

        DB::statement(
            'ALTER TABLE listings
             MODIFY price INT UNSIGNED NOT NULL,
             MODIFY discount_price INT UNSIGNED NULL,
             MODIFY pack_price INT UNSIGNED NULL,
             MODIFY pack_discount_price INT UNSIGNED NULL'
        );

        Schema::table('listings', function (Blueprint $table) {
            $table->unsignedInteger('effective_price')->nullable()
                ->storedAs('COALESCE(discount_price, price)');
            $table->index(['status', 'effective_price'], 'listings_status_effective_price_index');
        });
    }

    public function down(): void
    {
        if (DB::getDriverName() === 'sqlite') {
            return;
        }

        if (Schema::hasIndex('listings', 'listings_status_effective_price_index')) {
            Schema::table('listings', function (Blueprint $table) {
                $table->dropIndex('listings_status_effective_price_index');
            });
        }

        if (Schema::hasColumn('listings', 'effective_price')) {
            Schema::table('listings', function (Blueprint $table) {
                $table->dropColumn('effective_price');
            });
        }

        DB::statement(
            'ALTER TABLE listings
             MODIFY price DECIMAL(10, 2) NOT NULL,
             MODIFY discount_price DECIMAL(10, 2) NULL,
             MODIFY pack_price DECIMAL(10, 2) NULL,
             MODIFY pack_discount_price DECIMAL(10, 2) NULL'
        );

        Schema::table('listings', function (Blueprint $table) {
            $table->decimal('effective_price', 10, 2)->nullable()
                ->storedAs('COALESCE(discount_price, price)');
            $table->index(['status', 'effective_price'], 'listings_status_effective_price_index');
        });
    }
};
