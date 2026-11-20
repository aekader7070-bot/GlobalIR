# GIR — Store Listings Draft (AR / FR / EN)

Drafts only. Do **not** publish until the owner completes legal review and store declarations. Replace every `{OWNER_...}` placeholder before submission.

---

## العربية (Arabic)

**اسم التطبيق:** قارئ ذكي عالمي — GIR

**وصف قصير (80 حرفًا كحد أقصى):** حوّل مستنداتك إلى صوت مزامَن مع النص، بالعربية والفرنسية والإنجليزية.

**وصف كامل:**
قارئ ذكي عالمي يحوّل ملفات PDF وEPUB وTXT والنصوص الملصقة ومقالات الويب إلى صوت طبيعي، مع قراءة مزامَنة وإبراز للكلمات أو الجمل. استمع في الخلفية ومع شاشة القفل، وتحكّم بالسرعة والتخطي ومؤقت النوم، ونزّل الفصول للاستماع دون إنترنت.

يدعم العربية أولًا: واجهة RTL، نصوص مختلطة عربية/فرنسية/إنجليزية، تصحيح استخراج PDF العربي، وكشف لغة لكل جملة مع إمكانية التعديل اليدوي. يوفّر التطبيق ملخصات مدعومة باقتباسات من المستند، مع تمييز الحقائق من تفسير الذكاء الاصطناعي.

قبل أي استدعاء لمزوّد خارجي، يعرض التطبيق شاشة موافقة واضحة. يمكنك سحب الموافقة وتصدير بياناتك وحذف حسابك في أي وقت. عند غياب مزوّد السحابة، تتوفر قراءة صوتية على الجهاز.

**الكلمات المفتاحية:** PDF، صوت، عربي، RTL، TTS، قارئ، EPUB، ملخصات، بدون اتصال، {};

يرجى استبدال `{}` بكلمات مفتاحية إضافية يختارها المالك.

**سياسة الخصوصية:** `{OWNER_PRIVACY_URL}`
**موقع الدعم:** `{OWNER_SUPPORT_URL}`

---

## Français (French)

**Nom de l’application:** GIR — Lecteur intelligent global

**Description courte (80 caractères max) :** Transformez vos documents en audio synchronisé en arabe, français et anglais.

**Description complète :**
GIR convertit vos fichiers PDF, EPUB, TXT, vos textes collés et vos articles web en audio naturel, avec lecture et surlignage synchronisés au mot ou à la phrase. Écoutez en arrière-plan et sur l’écran verrouillé, réglez la vitesse, les sauts et la minuterie de veille, et téléchargez des chapitres pour une écoute hors ligne.

L’arabe est prioritaire : interface RTL, textes mixtes arabe/français/anglais, correction de l’extraction PDF arabe et détection de langue par phrase avec modification manuelle. L’application propose des résumés citant les passages du document, en distinguant les faits des interprétations de l’IA.

Avant tout appel à un fournisseur externe, une page de consentement s’affiche. Vous pouvez retirer ce consentement, exporter vos données et supprimer votre compte à tout moment. En l’absence de fournisseur cloud, une lecture vocale locale est disponible.

**Mots-clés :** PDF, audio, arabe, RTL, TTS, lecture, EPUB, résumés, hors ligne, {}

Veuillez remplacer `{}` par des mots-clés supplémentaires choisis par le propriétaire.

**Politique de confidentialité :** `{OWNER_PRIVACY_URL}`
**Assistance :** `{OWNER_SUPPORT_URL}`

---

## English

**App name:** GIR — Global Intelligent Reader

**Short description (80 chars max):** Turn documents into synchronized audio in Arabic, French and English.

**Full description:**
GIR turns PDFs, EPUBs, TXT files, pasted text and web articles into natural audio with synchronized reading and word- or sentence-level highlighting. Listen in the background and on the lock screen, control speed, skipping and a sleep timer, and download chapters for offline listening.

Arabic is first-class: a RTL interface, mixed Arabic/French/English text, Arabic PDF extraction fixes, and per-sentence language detection with manual override. The app provides summaries that cite document passages and label FACT claims separately from AI interpretation.

A consent screen appears before any third-party provider call. You can withdraw consent, export your data and delete your account at any time. When cloud generation is unavailable, on-device speech is offered.

**Keywords:** PDF, audio, Arabic, RTL, TTS, reader, EPUB, summaries, offline, {}

Replace `{}` with additional owner-selected keywords.

**Privacy policy:** `{OWNER_PRIVACY_URL}`
**Support:** `{OWNER_SUPPORT_URL}`

---

## Data-safety summary for store forms (draft)

- **Collected:** email, display name, password hash, imported documents, reading progress, usage totals, consent records and audit metadata.
- **Not collected intentionally:** precise location, contacts, photos, advertising identifiers.
- **Shared with providers:** document text is sent to the configured TTS/LLM provider only after per-scope consent. Provider identity, retention posture and DPA remain UNVERIFIED until the owner completes the live provider review.
- **Encryption:** transport uses HTTPS in production; local session tokens use `expo-secure-store`; encrypted backups require an owner-managed key.
- **Deletion:** server-side deletion is immediate; local cache is purged on logout/account deletion; backup purge and retention schedule are documented in `docs/RUNBOOKS.md` and must be reflected in the final privacy policy.
- **AI transparency:** audio is AI-generated; summaries label FACT vs AI interpretation and show source passages.
