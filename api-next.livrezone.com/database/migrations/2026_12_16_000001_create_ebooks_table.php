<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('ebooks', function (Blueprint $table) {
            $table->id();
            $table->string('slug')->unique();
            $table->string('title');
            $table->string('author')->nullable();
            $table->text('description')->nullable();
            $table->string('category_code', 50)->nullable()->index();
            $table->string('language', 20)->default('fr')->index();
            $table->string('license', 120)->default('Domaine public — Libre de droit');
            $table->string('file_path', 500)->unique();
            $table->string('file_name', 255);
            $table->unsignedBigInteger('file_size')->default(0);
            $table->string('file_hash', 64)->nullable()->index();
            $table->unsignedInteger('page_count')->nullable();
            $table->string('cover_path', 500)->nullable();
            $table->unsignedBigInteger('downloads_count')->default(0);
            $table->boolean('is_published')->default(true)->index();
            $table->timestamp('published_at')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('ebooks');
    }
};
