<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Épinglage par utilisateur : un participant peut épingler une conversation
     * sans affecter l'autre participant, synchronisé entre mobile et web.
     */
    public function up(): void
    {
        Schema::table('chat_threads', function (Blueprint $table) {
            $table->boolean('is_pinned_user_one')->default(false)->after('deleted_for_user_two_at');
            $table->boolean('is_pinned_user_two')->default(false)->after('is_pinned_user_one');
        });
    }

    public function down(): void
    {
        Schema::table('chat_threads', function (Blueprint $table) {
            $table->dropColumn(['is_pinned_user_one', 'is_pinned_user_two']);
        });
    }
};
