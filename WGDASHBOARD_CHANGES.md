# WGDashboard - تغییرات اعمال شده

## مشکلات حل شده

### ۱. مشکل تاریخ (تاریخ‌های ۱ تا ۱۰ ثبت نمی‌شد)
**فایل:** `src/static/js/configuration.js`

**مشکل:** 
در خط 912، تابع `formatDate` برای روز از `date.getDate()` استفاده می‌کرد که برای روزهای ۱ تا ۹ بدون `padStart` کار نمی‌کرد.

**حل:**
```javascript
// قبل:
date.getDate()

// بعد:
date.getDate().toString().padStart(2, '0')
```

### ۲. محدودیت تعداد کاربر
**فایل‌ها:**
- `src/dashboard.py` (خطوط 1196-1198)
- `src/static/js/configuration.js` (خطوط 741-743)

**مشکل:**
سیستم اجازه اضافه کردن کاربران جدید را فقط تا زمانی که IP خالی موجود باشد می‌داد.

**حل:**
- محدودیت سمت سرور برداشته شد
- اگر IP کم باشد، سیستم به طور خودکار IPهای بیشتری از رنج شبکه تولید می‌کند
- محدودیت سمت کلاینت (جاوااسکریپت) نیز برداشته شد

## نحوه استفاده

### پیش‌نیازها
```bash
# نصب ویرگارد
sudo apt install wireguard -y

# فعال‌سازی forwarding
echo "net.ipv4.ip_forward=1" | sudo tee /etc/sysctl.d/99-wireguard.conf
sudo sysctl -p /etc/sysctl.d/99-wireguard.conf

# نصب پکیج‌های پایتون
pip install -r requirements.txt
```

### راه‌اندازی
```bash
cd src
chmod +x wgd.sh
./wgd.sh start
```

### دسترسی
- آدرس: `http://your_server_ip:10086`
- نام کاربری: `admin`
- رمز عبور: `admin`

## ساختار پروژه
```
project/
├── src/
│   ├── dashboard.py          # فایل اصلی اپلیکیشن Flask
│   ├── util.py               # توابع کمکی
│   ├── static/               # فایل‌های استاتیک (CSS, JS)
│   │   └── js/
│   │       └── configuration.js   # تغییر یافته
│   └── templates/            # قالب‌های HTML
├── requirements.txt
└── WGDASHBOARD_CHANGES.md    # این فایل
```
