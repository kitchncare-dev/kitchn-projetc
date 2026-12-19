// Dessins des pages d'erreur, au thème du site (clair et sombre) : un équipement de cuisine en panne, avec un peu
// d'humour. Décoratifs (aria-hidden). Une seule animation par dessin, coupée si l'appareil réduit les animations
// (classes `error-*` de globals.css).

const line = "fill-none stroke-foreground";

const common = {
  viewBox: "0 0 240 200",
  "aria-hidden": true,
  focusable: false,
  strokeWidth: 2.5,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

/** 404 : chambre froide ouverte, étagères vides, la page n'y est pas. */
export function EmptyColdRoom({ className }: { className?: string }) {
  return (
    <svg {...common} className={className}>
      <path d="M16 186h208" className="fill-none stroke-border" />
      {/* Air froid */}
      <g className="fill-none stroke-muted-foreground" strokeWidth={2}>
        <path d="M24 60c6-4 10 4 16 0s10 4 16 0" />
        <path d="M30 82c6-4 10 4 16 0" />
        <path d="M206 50l8-8M214 50l-8-8M210 40v12M204 46h12" />
      </g>
      {/* Caisson */}
      <rect x="58" y="20" width="104" height="164" rx="10" className="fill-card stroke-foreground" />
      <rect x="68" y="32" width="84" height="140" rx="4" className="fill-muted stroke-none" />
      <path d="M68 72h84M68 110h84M68 148h84" className={line} />
      {/* Ce qui reste : un pot et une brique */}
      <rect x="78" y="128" width="16" height="20" rx="3" className="fill-card stroke-foreground" />
      <path d="M78 134h16" className={line} />
      <path d="M126 92l12-4v18l-12 4z" className="fill-card stroke-foreground" />
      {/* Porte ouverte */}
      <path d="M162 20l38 14v136l-38 14z" className="fill-card stroke-foreground" />
      <path d="M190 80v40" className="fill-none stroke-brand" strokeWidth={4} />
      <path d="M170 140l22 6M170 156l22 6" className={line} strokeWidth={2} />
      {/* La page introuvable */}
      <g className="error-float">
        <text x="110" y="62" textAnchor="middle" className="fill-brand font-heading" fontSize="34" fontWeight="700">
          ?
        </text>
      </g>
    </svg>
  );
}

/** 500 : four qui fume, gratin un peu trop cuit. */
export function SmokingOven({ className }: { className?: string }) {
  return (
    <svg {...common} className={className}>
      <path d="M16 186h208" className="fill-none stroke-border" />
      {/* Fumée */}
      <g className="fill-none stroke-muted-foreground">
        <path d="M96 62c-6-8 6-12 0-20s6-12 0-20" className="error-smoke" />
        <path d="M120 62c-6-8 6-12 0-20s6-12 0-20" className="error-smoke error-smoke-2" />
        <path d="M144 62c-6-8 6-12 0-20s6-12 0-20" className="error-smoke error-smoke-3" />
      </g>
      {/* Corps */}
      <rect x="40" y="70" width="160" height="110" rx="10" className="fill-card stroke-foreground" />
      <path d="M40 96h160" className={line} />
      <circle cx="62" cy="83" r="6" className="fill-muted stroke-foreground" strokeWidth={2} />
      <circle cx="82" cy="83" r="6" className="fill-muted stroke-foreground" strokeWidth={2} />
      {/* Thermostat dans le rouge */}
      <path d="M156 88a14 14 0 0 1 28 0" className={line} strokeWidth={2} />
      <path d="M170 88l11-7" className="fill-none stroke-brand" strokeWidth={3} />
      {/* Porte */}
      <path d="M84 106h72" className={line} strokeWidth={4} />
      <rect x="58" y="114" width="124" height="54" rx="6" className="fill-muted stroke-foreground" />
      {/* Gratin carbonisé */}
      <path d="M84 156h72l-6 8H90z" className="fill-card stroke-foreground" strokeWidth={2} />
      <path d="M88 156l6-8 6 6 6-9 6 7 6-8 6 9 6-6 6 7 6-6 6 8" className="fill-none stroke-foreground" strokeWidth={2} />
      <path d="M52 180v6M188 180v6" className={line} />
    </svg>
  );
}

/** Service indisponible : machine à café hors service, en attente de son technicien. */
export function BrokenCoffeeMachine({ className }: { className?: string }) {
  return (
    <svg {...common} className={className}>
      <path d="M16 186h208" className="fill-none stroke-border" />
      {/* Machine */}
      <rect x="36" y="34" width="120" height="126" rx="10" className="fill-card stroke-foreground" />
      <path d="M36 54h120" className={line} />
      <circle cx="60" cy="76" r="11" className="fill-muted stroke-foreground" strokeWidth={2} />
      <path d="M60 76l-6 5" className="fill-none stroke-brand" strokeWidth={2.5} />
      <circle cx="88" cy="76" r="4" className="fill-muted stroke-foreground" strokeWidth={2} />
      <circle cx="102" cy="76" r="4" className="fill-muted stroke-foreground" strokeWidth={2} />
      {/* Groupe et tasse vide */}
      <rect x="76" y="98" width="40" height="12" rx="3" className="fill-muted stroke-foreground" />
      <path d="M90 110v6M102 110v6" className={line} strokeWidth={2} />
      <path d="M82 132h28l-3 18h-22z" className="fill-card stroke-foreground" strokeWidth={2} />
      <path d="M110 136c8 0 8 10 0 10" className={line} strokeWidth={2} />
      <rect x="56" y="150" width="80" height="10" rx="3" className="fill-muted stroke-foreground" strokeWidth={2} />
      <path d="M48 160v26M144 160v26" className={line} />
      {/* Étiquette qui se balance */}
      <g className="error-swing">
        <path d="M156 60l20 20" className={line} strokeWidth={1.5} />
        <rect x="164" y="80" width="70" height="26" rx="5" className="fill-card stroke-brand" strokeWidth={2} />
        <circle cx="176" cy="80" r="2.5" className="fill-brand" />
        <text x="199" y="97" textAnchor="middle" className="fill-brand" fontSize="10" fontWeight="500">
          Hors service
        </text>
      </g>
      {/* Clé plate posée */}
      <g className="fill-none stroke-muted-foreground">
        <path d="M180 178l26-10" strokeWidth={5} />
        <path d="M206 168c2-6 10-6 12-2l-6 3 1 5 6-2c0 6-8 9-12 5" strokeWidth={2.5} />
      </g>
    </svg>
  );
}
