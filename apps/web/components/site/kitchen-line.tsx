import { cn } from "@/lib/utils";

// La ligne de cuisine vue de face, comme sur le plan d'un cuisiniste : du froid à gauche, du chaud sous la hotte, la
// plonge et le bar à droite. Une unité = un centimètre. Un seul appareil a son voyant allumé : celui qui est en panne.
// Il est au centre du dessin, donc toujours visible : sur téléphone, la ligne est rognée de part et d'autre.
// Décoratif. À poser au bas d'une zone `on-enamel` : le bas du dessin est le sol.

export const LINE_RATIO = "min-h-50 w-full aspect-[1400/240]";

export function KitchenLine({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 1400 240"
      preserveAspectRatio="xMidYMax slice"
      strokeWidth="1.75"
      strokeLinecap="square"
      strokeLinejoin="miter"
      className={cn(
        "block fill-card stroke-muted-foreground [&_*]:[vector-effect:non-scaling-stroke]",
        className,
      )}
    >
      {/* Chambre froide : panneaux, porte à pentures, thermomètre */}
      <path d="M-20 14h226v226H-20z" />
      <path d="M52 240V38h102v202M62 240V48h82v192M52 72h16M52 196h16M134 128v34M172 60h22v14h-22M-20 52h72" />
      {/* Armoire réfrigérée à deux portes */}
      <path d="M226 34h128v198H226zM226 58h128M290 58v174M280 122v38M300 122v38M238 232v8M342 232v8M238 46h34" />
      {/* Table réfrigérée, bacs au mur */}
      <path d="M376 150h184v82H376zM372 142h192v8H372zM437 150v82M499 150v82M427 182v20M489 182v20M550 182v20M388 232v8M548 232v8" />
      <path d="M380 92h172v5H380zM394 97v10M538 97v10M392 70h32v22h-32zM430 76h26v16h-26zM462 66h20v26h-20zM500 74h38v18h-38z" />
      <path d="M396 130h40v12h-40zM452 126h26v16h-26M465 126v-12" />
      {/* Hotte, sur toute la ligne de cuisson */}
      <path d="M598 0h366l22 44v12H576V44zM576 44h410M640 44v12M706 44v12M772 44v12M838 44v12M904 44v12" />
      {/* Friteuse */}
      <path d="M584 142h52v90h-52zM584 160h52M588 142v-18h18v18M614 142v-18h18v18M597 124v-14h-12M623 124v-14h12M590 232v8M630 232v8M598 176h24" />
      {/* Four mixte sur son support : l'appareil en panne */}
      <g className="stroke-foreground">
        <path d="M654 176h92v56h-92zM660 232v8M740 232v8M654 194h92M654 212h92" />
        <path d="M648 78h104v98H648zM728 78v98M656 88h64v78h-64zM664 88v78M656 106h64M656 124h64M656 142h64" />
        <path d="M735 112h10M735 120h10M740 146v12" />
        <rect x="734" y="88" width="12" height="12" rx="1" className="fill-primary stroke-primary" />
      </g>
      {/* Piano à quatre feux, casseroles */}
      <path d="M770 150h112v82H770zM766 142h120v8H766zM770 168h112M782 180h88v40h-88zM796 188h60M780 232v8M872 232v8" />
      <path d="M784 159h2M806 159h2M828 159h2M850 159h2M780 138h38M834 138h38M784 108h30v30h-30zM814 116h12M840 120h28v18h-28zM868 126h14" />
      {/* Marmite */}
      <path d="M900 142h64v78h-64zM896 132h72v10H896zM924 124h16v8H924zM906 220v20M958 220v20M932 188v14M914 158h36" />
      {/* Plonge : table d'entrée, douchette, lave-vaisselle à capot */}
      <path d="M1000 152h92v8h-92zM1006 160v80M1012 160h52v30h-52zM1038 152V92h20v14M1054 106h8" />
      <path d="M1092 92h76v68h-76zM1088 160h84v14h-84zM1096 174v66M1164 174v66M1096 206h68M1108 104h44M1168 132h10v28" />
      <path d="M1172 152h40v8h-40M1206 160v80M1178 152v-18h28v18M1186 134v18M1198 134v18" />
      {/* Bar : machine à café à deux groupes, moulin, tasses */}
      <path d="M1232 148h190v84h-190zM1226 138h200v10h-200zM1295 148v84M1358 148v84M1242 232v8M1285 184v18M1348 184v18" />
      <path d="M1244 82h84v20h-84zM1250 102v28M1322 102v28M1244 130h84v8h-84zM1264 102v8h14v-8M1294 102v8h14v-8M1266 122h10v8h-10zM1296 122h10v8h-10zM1254 92h2M1316 92h2M1250 74h12v8h-12zM1266 74h12v8h-12z" />
      <path d="M1348 104h22v34h-22zM1346 82h26l-4 22h-18zM1344 116h4" />
    </svg>
  );
}
