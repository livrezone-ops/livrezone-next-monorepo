<?php

namespace App\Notifications;

use App\Models\ReferralReward;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Notification;

/**
 * Notification in-app lorsqu'un parrain dispose d'assez de parrainages pour
 * échanger un palier — aucune attribution automatique : il choisit lui-même.
 */
class ReferralRewardEligible extends Notification implements ShouldQueue
{
    use Queueable;

    public function __construct(
        public ReferralReward $reward,
    ) {}

    public function via(object $notifiable): array
    {
        return ['database'];
    }

    public function toArray(object $notifiable): array
    {
        return [
            'type' => 'referral_reward_eligible',
            'title' => 'Récompense de parrainage disponible 🎁',
            'body' => "Vous pouvez désormais utiliser {$this->reward->threshold_value} parrainages pour « {$this->reward->name} » ({$this->reward->rewardLabel()}).",
            'reward_id' => $this->reward->id,
            'reward_type' => $this->reward->reward_type,
            'url' => '/referral',
        ];
    }
}
