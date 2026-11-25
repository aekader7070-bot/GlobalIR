# GIR — Production Deployment Runbook (prepared, not executed)

**التاريخ:** 2026-11-23  
**الحالة:** مسودة تشغيلية جاهزة للتنفيذ من المالك. **لم يُنفَّذ أي نشر، ولم تُستعمل مفاتيح أو بيانات حقيقية داخل الـ sandbox.**  
**المرجع:** `OWNER_QUEUE.md` البند 7، و`docs/CHECKLIST_MAPPING.md` عناصر A.

الهدف هو رفع الجاهزية التشغيلية من ~36% إلى ~75–81% بحزمة واحدة: مفاتيح + دومين/TLS + استضافة + نسخ احتياطي + سجلات/تنبيهات.

---

## 0. المدخلات المطلوبة من المالك (لا تُكتب في المستند)

| المدخل | مثال غير سري | ملاحظة |
|---|---|---|
| نطاق API | `api.example.com` | يجب أن يشير سجل DNS A/AAAA إلى IP الخادم. |
| خادم VPS | Ubuntu 24.04 + IP عام | يكفي مثيل صغير للم VPS MVP. اختيار المزوّد/الدفع owner-only. |
| JWT secret | `(يولّد محلياً)` | 48 بايت عشوائي، لا يُطبع في الشات. |
| backup key | `(يولّد محلياً)` | base64 لـ 32 بايت. فقدانه = فقدان الأرشيفات. |
| مفاتيح المزوّدين | `(اختياري للاختبار)` | تبقى في `/etc/gir/gir.env` فقط، ولا تدخل الموبايل. |
| قناة مراقبة | بريد/سلاك/أي قناة يملكها المالك | للتنبيه على `billing.spend_denied`. |

---

## 1. توليد الأسرار في الخادم (لا طباعتها)

```bash
sudo install -d -m 700 /etc/gir
sudo touch /etc/gir/gir.env
sudo chmod 600 /etc/gir/gir.env

sudo bash -c 'umask 077
cat >> /etc/gir/gir.env <<EOF
NODE_ENV=production
HOST=127.0.0.1
PORT=8787
PUBLIC_BASE_URL=https://api.example.com
CORS_ORIGINS=
JWT_SECRET=$(node -e "process.stdout.write(require(\"crypto\").randomBytes(48).toString(\"base64url\"))")
GIR_BACKUP_KEY=$(node -e "process.stdout.write(require(\"crypto\").randomBytes(32).toString(\"base64\"))")
TRUSTED_PROXIES=127.0.0.1
BACKUP_RETENTION_DAYS=7
DATA_DIR=/var/lib/gir/data
EOF'
```

ثم يضيف المالك مفاتيح `ELEVENLABS_API_KEY` و`LLM_API_KEY` إلى الملف نفسه إن أراد تفعيل المزوّدين.  
`TRUSTED_PROXIES=127.0.0.1` صحيح فقط لأن Caddy سيكون على نفس الجهاز؛ لا تضف أي IP آخر إلا إذا كان proxy معروفاً.

---

## 2. تثبيت الكود وبناء RC

```bash
sudo apt update && sudo apt install -y git curl ca-certificates nodejs npm caddy
node -v   # يجب أن يكون 24.x أو 22.5+ على الأقل

sudo mkdir -p /opt/gir /var/lib/gir/data /var/backups/gir /var/log/gir
sudo chown -R root:root /var/lib/gir /var/backups/gir

cd /opt
sudo git clone <REPO_URL> gir
cd /opt/gir
# إذا أردت الوسم المُتحقق منه تحديداً:
sudo git checkout v0.1.0-rc1
sudo npm ci
sudo npm run build
sudo npm run typecheck
sudo npm test
sudo npm run secret-scan
```

> ملاحظة: شجرة العمل المحلية قد تحتوي تغييرات غير ملتزمة لاحقة للوسم. اختر صراحةً بين الوسم `v0.1.0-rc1` أو الالتزام بتلك التغييرات وإعادة التحقق قبل النشر.

---

## 3. خدمة API عبر systemd

```bash
sudo tee /etc/systemd/system/gir-api.service >/dev/null <<'EOF'
[Unit]
Description=GIR API
After=network.target

[Service]
Type=simple
User=root
WorkingDirectory=/opt/gir
EnvironmentFile=/etc/gir/gir.env
ExecStart=/usr/bin/npm run start -w @gir/api
Restart=on-failure
RestartSec=3
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full
ReadWritePaths=/var/lib/gir /var/backups/gir /var/log/gir

[Install]
WantedBy=multi-user.target
EOF

sudo systemctl daemon-reload
sudo systemctl enable --now gir-api
sudo systemctl status gir-api --no-pager
```

---

## 4. TLS والدومين عبر Caddy

```bash
sudo tee /etc/caddy/Caddyfile >/dev/null <<'EOF'
api.example.com {
  reverse_proxy 127.0.0.1:8787
}
EOF

sudo systemctl reload caddy
curl -fsS https://api.example.com/health
```

النتيجة المتوقعة:

```json
{"ok":true,"service":"gir-api","version":"0.1.0","providers":{"tts":"disabled","llm":"disabled"}}
```

إذا وُضعت مفاتيح المزوّدين تتغير `providers` إلى `enabled`. لا تُرسل مفاتيح حقيقية إلى أي جهة اختبار.

---

## 5. الجدار الناري

```bash
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw --force enable
sudo ufw status
```

منفذ 8787 يجب ألا يكون مفتوحاً للعالم؛ Caddy يصل إليه عبر loopback فقط.

---

## 6. النسخ الاحتياطي الدوري

```bash
sudo tee /usr/local/bin/gir-backup >/dev/null <<'EOF'
#!/bin/bash
set -a
. /etc/gir/gir.env
set +a
cd /opt/gir
/usr/bin/node scripts/backup.mjs >> /var/log/gir-backup.log 2>&1
/usr/bin/node scripts/prune-backups.mjs /var/backups/gir "${BACKUP_RETENTION_DAYS:-7}" --confirm >> /var/log/gir-backup.log 2>&1
EOF
sudo chmod 750 /usr/local/bin/gir-backup

sudo tee /etc/cron.d/gir-backup >/dev/null <<'EOF'
0 3 * * * root /usr/local/bin/gir-backup
EOF
```

يجب نقل الأرشيفات إلى تخزين خارجي تديره أنت. جدول الحذف المعتمد في المسودة: حذف فوري من الخادم، تنظيف الأرشيف خلال 24 ساعة، تقليم 7 أيام.

---

## 7. مراقبة السجلات والتنبيهات

التنبيه المطلوب هو على حدث التدقيق:

```sql
SELECT created_at, action, metadata_json
FROM audit_log
WHERE action = 'billing.spend_denied'
ORDER BY created_at DESC;
```

القواعد:
- اربط هذا الاستعلام بقناة مراقبة يملكها المالك.
- لا تُرسل محتوى المستندات ولا أي مفتاح في التنبيه.
- رمز الحدث: `USER_SPEND_CAP` أو `GLOBAL_SPEND_CAP`، والحقل `scope` يوضح النطاق.

---

## 8. ربط الموبايل بالخادم

في شاشة Settings في التطبيق:

```text
https://api.example.com
```

لا تستعمل HTTP خارج شبكة محلية أو بيئة dev موثوقة. بعد التبديل، أعد تسجيل الدخول وتأكد من شاشة الموافقة.

---

## 9. التحقق النهائي

```bash
curl -fsS https://api.example.com/health
sudo systemctl is-active gir-api
sudo journalctl -u gir-api -n 50 --no-pager
sudo tail -n 20 /var/log/gir-backup.log
npm run secret-scan --prefix /opt/gir
```

قائمة تحقق:
- [ ] `/health` يستجيب 200 عبر HTTPS.
- [ ] لا يوجد منفذ 8787 مكشوف للعالم.
- [ ] النسخ الاحتياطي أنتج `.girbackup` ونجح التقليم.
- [ ] قناة مراقبة `billing.spend_denied` مفعّلة.
- [ ] الموبايل يستطيع تسجيل الدخول والموافقة وإنشاء مستند تجريبي.

---

## 10. التراجع

```bash
sudo systemctl stop gir-api
sudo cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.gir.bak
sudo systemctl reload caddy
# ثم استعادة النسخة حسب docs/RUNBOOKS.md قسم 3
```

لا تحذف `/var/lib/gir/data` قبل التأكد من وجود أرشيف صالح وقابل للفك بـ `GIR_BACKUP_KEY`.

---

## الحدود

هذا المستند لا يمنح صلاحية إنشاء حساب سحابي، أو شراء دومين، أو الوصول إلى شبكة الإنتاج، أو إرسال بيانات حقيقية. كل ذلك في `OWNER_QUEUE.md`. لم يُنفَّذ أي شيء منه هنا.
