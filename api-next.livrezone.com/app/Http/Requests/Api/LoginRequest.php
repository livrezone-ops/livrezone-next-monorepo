<?php

namespace App\Http\Requests\Api;

use Illuminate\Foundation\Http\FormRequest;

class LoginRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
            // « Se souvenir de moi » (jeton remember_me Laravel). Optionnel :
            // envoyé uniquement par l'app Android d'administration. Absent par
            // défaut → comportement inchangé pour le site.
            'remember' => ['sometimes', 'boolean'],
        ];
    }
}
