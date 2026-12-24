# Dravo BIM — sketch-dən layihə paketinə qədər (plan)

Tarix: 2026-12-20 · Status: icrada

## Məqsəd

İstifadəçi Dravo-da kütlə (massing) eskizi çəkir → bir kliklə BIM sistemi footprint-lər əsasında
memarlıq və konstruksiyanı tamamlayır → IFC, hesabat və tam layihə paketi çıxır: planlar, fasadlar,
kəsiklər, renderlər, title block-lu vərəqlər və smeta.

## Qərar: Dravo CAD BIM xidməti kimi

İlk plan BimCraft-ı (getcadcraft) nəzərdə tuturdu. Onun əvəzinə **Dravo CAD** seçildi
(`3dgen-engine` MIT, C#/.NET 10, IFC-native model, öz B-rep nüvəsi; `3dgen-ai` Python studio):

- Azərbaycan normaları daxilindədir (AzDTN 2.3-1 seysmika, AzDTN 2.7-3, SNiP 31-02, DŞAK dam altı qaydası);
- smeta AZN, ƏDV 18%, "AZ-xx-xxx" kodlu bölmələr;
- OR-Tools ilə otaq planı həlledicisi (`layout_solver`) və tam ev dizayneri (`house_designer`):
  otaqlar, qapı-pəncərələr, pilləkən, karkas, dam, giriş, seysmik yoxlama;
- `concept_builder`: mərtəbə footprint-lərindən sokol, bünövrə, divar, döşəmə, sütun-tir, dam, kəsik, vərəq;
- IFC4 ixracı, plan və vərəq PDF-ləri, smeta CSV, GLB model.

2026-12-20 sınağı: 12×9 m, iki mərtəbəli konsept → 11 divar, 2 döşəmə, 12 sütun, 12 tir, 6 bünövrə,
2 açılış, 28° hip dam; IFC4 273 KB; Azərbaycan hərfli adlar düzgün.

İstifadəçi yalnız Dravo interfeysini görür; Dravo BIM arxa planda işləyir:

```
Dravo (eskiz, UI) ──konsept JSON──► Dravo serveri /api/bim/* (proxy) ──► Dravo BIM studio :8080 ──► .NET mühərrik :47810
        ▲                                                                         │
        └──── GLB, plan/vərəq PDF, fasad/kəsik çertyojları, smeta, IFC ◄──────────┘
```

Dravo BIM yalnız 127.0.0.1-ə bağlanır və başqa saytın brauzer sorğularını rədd edir, ona görə brauzer
ona birbaşa yox, Dravo serverinin proxy-si ilə müraciət edir.

## Fazalar

### Faza A — körpü
- `devshell/serve.mjs`: `/api/bim/*` → `DRAVO_BIM_URL` (default `http://127.0.0.1:8080`); `DRAVO_BIM_DIR`
  verilibsə Dravo BIM studio avtomatik işə salınır. Qoruma AI proxy-si ilə eynidir (yalnız bu kompüter, bu səhifə).
- `app/dravo-bim-concept.js` (DOM-suz): Dravo modelindən konsept JSON — mərtəbə hündürlüyü üzrə kəsiklər,
  ən böyük kontur `footprint`, qalanları `extrusions`; tag-lərlə semantika:
  `Otaq`/`Zone` → zonalar, `Qapı`/`Door` və `Pəncərə`/`Window` → açılışlar, `Sütun`/`Column` → sütunlar.
- `app/dravo-bim.js`: başlıqda "BIM" düyməsi və panel; nəticə GLB kimi Dravo-nun 3D görünüşündə.

### Faza B — avto-tamamlama
- Dravo BIM-də `server/dravo_link.py` və `/api/dravo/design`: Dravo-nun ortoqonal konturu ilə ev dizayneri
  (otaq proqramı: mərtəbə, yataq otağı sayı, açıq mətbəx) → variantlar → `/api/house/build`.
- Kontur ortoqonal deyilsə və ya mərtəbələr fərqlidirsə: `concept_builder` (qabıq + konstruksiya).

### Faza C — layihə paketi
- Paneldə: planlar (hər mərtəbə PDF), fasadlar və kəsiklər (çertyoj → SVG), vərəqlər (PDF), smeta (cədvəl + CSV),
  IFC, render (Dravo-nun realistik rejimi).
- "Layihə paketi" ZIP: IFC + PDF-lər + SVG-lər + smeta CSV + GLB + render PNG.

## Məhdudiyyətlər
- Smeta qiymətləri Dravo BIM-in qiymət kitabxanasından gəlir; boşdursa cəmlər 0-dır (`/api/cost/import`).
- Hostinq: `manifold` native kitabxanası yalnız win-x64 və osx-arm64 üçün var.
- `3dgen-ai` qovluğunda LICENSE faylı yoxdur.

## Studio (once a BIM building is in the scene) — done

- **BIM dock** (`app/dravo-bim-studio.js`), left of the bottom dock: Divar, Qapı, Pəncərə, Otaq, Yenilə; the rest in a box
  (Çəkmə: Sütun, Ölçü, Mətn, Ştrix, Tamamla · Görünüş: Plan, Fasad, Kəsik, Karkas, Vərəqlər · Təhvil: Smeta, IFC, Paket,
  Memar AI, BIM paneli). In Dravo CAD it stands at the right edge. Icons: `devshell/make-bim-icons.mjs` (the two-tone pack).
- **Dravo CAD**: the Dravo BIM studio page, same-origin under `/cad/` (`devshell/serve.mjs` `cadTarget`/`proxyCad`; its own
  absolute requests are told apart by the Referer), with Dravo's name, accent and theme (`app/dravo-cad-embed.{js,css}`).
- **View switch** Eskiz · Model · CAD · Realistik. An edit in Dravo CAD is re-imported into the 3D model when leaving CAD;
  a changed sketch shows "Eskiz dəyişib · BIM-i yenilə", which rebuilds the building from it (asking first when CAD or
  architect edits would be lost). Dravo AI drives it with `studio_view`.
