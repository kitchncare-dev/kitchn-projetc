// Paramètres versionnés de la plateforme : diffusion (A41, F14) et délais des devis (A42, F15).

type Version = { id: string; version: number; created_by: string | null; created_at: string };

export type DispatchSettings = Version & {
  zone_a_km: number;
  zone_b_km: number;
  urgent_wave_minutes: number;
  normal_wave_minutes: number;
  scheduled_wave_minutes: number;
  scheduled_cutoff_hours: number;
  price_increase_percent: number;
  travel_fee_commission_percent: number;
  arrival_radius_m: number;
  arrival_minutes: number;
};

export type QuoteSettings = Version & { decision_minutes: number; scheduling_hours: number };

/** Champ entier d'un formulaire de paramètres ; les bornes sont vérifiées par l'API. */
export type SettingField = { key: string; label: string; unit: string };
export type SettingGroup = { title: string; help?: string; fields: SettingField[] };
