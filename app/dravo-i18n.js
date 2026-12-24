/* Dravo — Comprehensive 7-Language Live i18n Engine (Default: Azerbaijani 'az')
 * Languages: AZ (Azərbaycan), EN (English), RU (Русский), TR (Türkçe),
 *            AR (العربية — LTR), FA (فارسی — LTR), UZ (Oʻzbekcha)
 */
(function () {
  const LANGS = [
    { code: 'az', short: 'AZ', name: 'Azərbaycan' },
    { code: 'en', short: 'EN', name: 'English' },
    { code: 'ru', short: 'RU', name: 'Русский' },
    { code: 'tr', short: 'TR', name: 'Türkçe' },
    { code: 'ar', short: 'AR', name: 'العربية' },
    { code: 'fa', short: 'FA', name: 'فارسی' },
    { code: 'uz', short: 'UZ', name: 'Oʻzbekcha' },
  ];

  // Key: exact English phrase -> [az, ru, tr, ar, fa, uz]
  const DICT = {
    // Brand & Header
    '3D Studio': ['3D Studiya', '3D Студия', '3D Stüdyo', 'استوديو 3D', 'استودیو 3D', '3D Studiya'],
    'Help': ['Kömək', 'Справка', 'Yardım', 'مساعدة', 'راهنما', 'Yordam'],
    'Settings': ['Tənzimləmələr', 'Настройки', 'Ayarlar', 'الإعدادات', 'تنظیمات', 'Sozlamalar'],
    'Full screen': ['Tam ekran', 'Полный экран', 'Tam ekran', 'ملء الشاشة', 'تمام صفحه', 'Toʻliq ekran'],
    'Outliner and components': ['Struktur və komponentlər', 'Структура и компоненты', 'Anahat ve bileşenler', 'الهيكل والمكونات', 'ساختار و اجزا', 'Tuzilma va komponentlar'],
    'Entity info, style and scenes': ['Obyekt, stil və səhnələr', 'Свойства, стиль и сцены', 'Varlık, stil ve sahneler', 'الخصائص والنمط والمشاهد', 'اطلاعات، سبک و صحنه‌ها', 'Obyekt, uslub va sahnalar'],
    'Toggle left universal panel': ['Sol paneli aç/bağla', 'Левая панель', 'Sol paneli aç/kapat', 'إظهار/إخفاء اللوحة اليسرى', 'نمایش/مخفی پنل چپ', 'Chap panelni ochish/yopish'],
    'Toggle right universal panel': ['Sağ paneli aç/bağla', 'Правая панель', 'Sağ paneli aç/kapat', 'إظهار/إخفاء اللوحة اليمنى', 'نمایش/مخفی پنل راست', 'Oʻng panelni ochish/yopish'],
    'Toggle Light / Dark theme': ['Açıq / Tünd tema', 'Светлая / Тёмная тема', 'Açık / Koyu tema', 'تبديل الوضع الفاتح/الداكن', 'تغییر تم روشن/تاریک', 'Yorugʻ / Qorongʻi mavzu'],
    'About Dravo': ['Dravo haqqında', 'О Dravo', 'Dravo hakkında', 'حول Dravo', 'درباره Dravo', 'Dravo haqida'],
    'Dravo settings': ['Dravo tənzimləmələri', 'Настройки Dravo', 'Dravo ayarları', 'إعدادات Dravo', 'تنظیمات Dravo', 'Dravo sozlamalari'],
    'Preferences…': ['Seçimlər…', 'Параметры…', 'Tercihler…', 'التفضيلات…', 'ترجیحات…', 'Parametrlar…'],

    // Universal Panel Tabs
    'Tree': ['Ağac', 'Дерево', 'Ağaç', 'الشجرة', 'درخت', 'Daraxt'],
    'Library': ['Kitabxana', 'Библиотека', 'Kütüphane', 'المكتبة', 'کتابخانه', 'Kutubxona'],
    'All': ['Hamısı', 'Все', 'Tümü', 'الكل', 'همه', 'Barchasi'],
    'Info': ['Məlumat', 'Инфо', 'Bilgi', 'معلومات', 'اطلاعات', 'Maʼlumot'],
    'Style': ['Stil', 'Стиль', 'Stil', 'النمط', 'سبک', 'Uslub'],
    'Scenes': ['Səhnələr', 'Сцены', 'Sahneler', 'المشاهد', 'صحنه‌ها', 'Sahnalar'],
    'Pro': ['Pro', 'Про', 'Pro', 'متقدم', 'حرفه‌ای', 'Pro'],

    // Toolbar Groups
    'Draw': ['ÇƏK', 'РИСОВ.', 'ÇİZ', 'رسم', 'ترسیم', 'CHIZ'],
    'Modify': ['DƏYİŞ', 'ИЗМЕН.', 'DÜZENLE', 'تعديل', 'ویرایش', 'OʻZGARTIR'],
    'Organize': ['TƏŞKİL', 'ОРГАН.', 'DÜZEN', 'تنظيم', 'سازمان', 'TARTIB'],
    'View': ['BAXIŞ', 'ВИД', 'GÖRÜNÜM', 'منظور', 'نما', 'KOʻRINISH'],
    'File': ['Fayl', 'Файл', 'Dosya', 'ملف', 'فایل', 'Fayl'],
    'Edit': ['Redaktə', 'Правка', 'Düzenle', 'تحرير', 'ویرایش', 'Tahrirlash'],
    'Camera': ['Kamera', 'Камера', 'Kamera', 'الكاميرا', 'دوربین', 'Kamera'],

    // File & Edit Actions
    'New': ['Yeni', 'Новый', 'Yeni', 'جديد', 'جدید', 'Yangi'],
    'New model': ['Yeni layihə', 'Новая модель', 'Yeni model', 'نموذج جديد', 'مدل جدید', 'Yangi model'],
    'Open': ['Aç', 'Открыть', 'Aç', 'فتح', 'باز کردن', 'Ochish'],
    'Save': ['Saxla', 'Сохранить', 'Kaydet', 'حفظ', 'ذخیره', 'Saqlash'],
    'Save as': ['Fərqli saxla', 'Сохранить как', 'Farklı kaydet', 'حفظ باسم', 'ذخیره با نام', 'Boshqacha saqlash'],
    'Save a copy': ['Surətini saxla', 'Сохранить копию', 'Kopya kaydet', 'حفظ نسخة', 'ذخیره کپی', 'Nusxa saqlash'],
    'Close': ['Bağla', 'Закрыть', 'Kapat', 'إغلاق', 'بستن', 'Yopish'],
    'Close group': ['Qrupu bağla', 'Закрыть группу', 'Grubu kapat', 'إغلاق المجموعة', 'بستن گروه', 'Guruhni yopish'],
    'Import': ['İmport', 'Импорт', 'İçe aktar', 'استيراد', 'وارد کردن', 'Import'],
    'Export': ['İxrac', 'Экспорт', 'Dışa aktar', 'تصدير', 'خروجی', 'Eksport'],
    'Model': ['Model', 'Модель', 'Model', 'النموذج', 'مدل', 'Model'],
    'Undo': ['Geri al', 'Отменить', 'Geri al', 'تراجع', 'بازگشت', 'Bekor qilish'],
    'Redo': ['İrəli al', 'Повторить', 'Yinele', 'إعادة', 'تکرار', 'Qaytarish'],
    'Cut': ['Kəs', 'Вырезать', 'Kes', 'قص', 'برش', 'Kesish'],
    'Copy': ['Kopyala', 'Копировать', 'Kopyala', 'نسخ', 'کپی', 'Nusxalash'],
    'Paste': ['Yapışdır', 'Вставить', 'Yapıştır', 'لصق', 'چسباندن', 'Joylashtirish'],
    'Paste in place': ['Yerində yapışdır', 'Вставить на место', 'Yerine yapıştır', 'لصق في المكان', 'چسباندن در محل', 'Joyiga qoʻyish'],
    'Duplicate and move': ['Kopyala və köçür', 'Дублировать и переместить', 'Çoğalt ve taşı', 'تكرار وتحريك', 'تکثیر و جابجایی', 'Nusxalab koʻchirish'],
    'Repeat the last command': ['Son əmri təkrarla', 'Повторить команду', 'Son komutu tekrarla', 'تكرار آخر أمر', 'تکرار آخرین دستور', 'Oxirgi buyruqni takrorlash'],
    'Delete': ['Sil', 'Удалить', 'Sil', 'حذف', 'حذف', 'Oʻchirish'],
    'Delete guides': ['Bələdçiləri sil', 'Удалить направляющие', 'Kılavuzları sil', 'حذف الخطوط الإرشادية', 'حذف خطوط راهنما', 'Yoʻnaltiruvchilarni oʻchirish'],
    'Select all': ['Hamısını seç', 'Выделить всё', 'Tümünü seç', 'تحديد الكل', 'انتخاب همه', 'Hammasini tanlash'],
    'Select none': ['Seçimi ləğv et', 'Снять выделение', 'Seçimi kaldır', 'إلغاء التحديد', 'لغو انتخاب', 'Tanlovni bekor qilish'],
    'Hide': ['Gizlət', 'Скрыть', 'Gizle', 'إخفاء', 'مخفی کردن', 'Yashirish'],
    'Unhide all': ['Hamısını göstər', 'Показать все', 'Tümünü göster', 'إظهار الكل', 'نمایش همه', 'Hammasini koʻrsatish'],
    'Show all again': ['Hamısını yenidən göstər', 'Показать всё снова', 'Tümünü tekrar göster', 'إظهار الكل مجدداً', 'نمایش مجدد همه', 'Hammasini yana koʻrsatish'],
    'Isolate (hide the rest)': ['İzolə et (qalanını gizlət)', 'Изолировать', 'Yalıt (diğerlerini gizle)', 'عزل (إخفاء الباقي)', 'ایزوله (مخفی کردن بقیه)', 'Ajratib koʻrsatish'],
    'Invert hidden': ['Gizliləri tərsinə çevir', 'Инвертировать скрытые', 'Gizlileri ters çevir', 'عكس المخفي', 'معکوس کردن مخفی‌ها', 'Yashirinlarni almashtirish'],
    'Hidden objects': ['Gizli obyektlər', 'Скрытые объекты', 'Gizli nesneler', 'العناصر المخفية', 'اشیاء مخفی', 'Yashirin obyektlar'],
    'Hide rest of model': ['Modelin qalanını gizlət', 'Скрыть остальную модель', 'Modelin kalanını gizle', 'إخفاء باقي النموذج', 'مخفی کردن بقیه مدل', 'Modelning qolganini yashirish'],
    'More': ['Daha çox', 'Ещё', 'Daha fazla', 'المزيد', 'بیشتر', 'Koʻproq'],
    'Views': ['Görünüşlər', 'Виды', 'Görünümler', 'المناظير', 'نماها', 'Koʻrinishlar'],
    'Print stage': ['Çap səhnəsi', 'Печать 3D', 'Baskı sahnesi', 'مرحلة الطباعة', 'مرحله چاپ', 'Chop etish'],

    // Camera & Standard Views
    'Orbit': ['Orbit', 'Орбита', 'Yörünge', 'مدار', 'مدار', 'Orbita'],
    'Pan': ['Sürüşdür', 'Панорама', 'Kaydır', 'تحريك العرض', 'جابجایی دید', 'Surish'],
    'Zoom': ['Yaxınlaşdır', 'Масштаб', 'Yakınlaştır', 'تكبير', 'بزرگنمایی', 'Kattalashtirish'],
    'Extents': ['Hamısını sığdır', 'Показать всё', 'Tümünü sığdır', 'ملء العرض', 'نمایش کامل', 'Hammasini sigʻdirish'],
    'Previous view': ['Əvvəlki kamera', 'Предыдущий вид', 'Önceki görünüm', 'المنظور السابق', 'نمای قبلی', 'Oldingi koʻrinish'],
    'Previous': ['Əvvəlki', 'Назад', 'Önceki', 'السابق', 'قبلی', 'Oldingi'],
    'Top': ['Yuxarıdan', 'Сверху', 'Üst', 'أعلى', 'بالا', 'Yuqoridan'],
    'Front': ['Öndən', 'Спереди', 'Ön', 'أمام', 'جلو', 'Oldindan'],
    'Right': ['Sağdan', 'Справа', 'Sağ', 'يمين', 'راست', 'Oʻngdan'],
    'Left': ['Soldan', 'Слева', 'Sol', 'يسار', 'چپ', 'Chapdan'],
    'Back': ['Arxadan', 'Сзади', 'Arka', 'خلف', 'پشت', 'Orqadan'],
    'Bottom': ['Aşağıdan', 'Снизу', 'Alt', 'أسفل', 'پایین', 'Pastdan'],
    'Iso': ['İzometrik', 'Изометрия', 'İzometrik', 'أيزومتري', 'ایزومتریک', 'Izometrik'],
    'Perspective': ['Perspektiv', 'Перспектива', 'Perspektif', 'منظور', 'پرسپکتیو', 'Perspektiva'],
    'Four views': ['4 görünüş', '4 вида', '4 görünüm', '4 مناظير', '۴ نما', '4 koʻrinish'],
    'Float a view': ['Üzən görünüş', 'Плавающее окно вида', 'Yüzen görünüm', 'منظور عائم', 'نمای شناور', 'Suzuvchi koʻrinish'],
    'Presentation view': ['Təqdimat görünüşü', 'Режим презентации', 'Sunum görünümü', 'وضع العرض', 'نمای ارائه', 'Taqdimot koʻrinishi'],
    'Section': ['Kəsik', 'Сечение', 'Kesit', 'مقطع', 'برش', 'Kesim'],

    // Modeling Tools
    'Select': ['Seç', 'Выбор', 'Seç', 'تحديد', 'انتخاب', 'Tanlash'],
    'Line': ['Xətt', 'Линия', 'Çizgi', 'خط', 'خط', 'Chiziq'],
    'Rectangle': ['Düzbucaqlı', 'Прямоугольник', 'Dikdörtgen', 'مستطيل', 'مستطیل', 'Toʻrtburchak'],
    'Circle': ['Dairə', 'Круг', 'Daire', 'دائرة', 'دایره', 'Doira'],
    'Polygon': ['Çoxbucaqlı', 'Многоугольник', 'Çokgen', 'مضلع', 'چندضلعی', 'Koʻpburchak'],
    'Arc': ['Qövs', 'Дуга', 'Yay', 'قوس', 'کمان', 'Yoy'],
    'Arc center': ['Mərkəzdən qövs', 'Дуга от центра', 'Merkezden yay', 'قوس من المركز', 'کمان از مرکز', 'Markazdan yoy'],
    'Curve': ['Əyri', 'Кривая', 'Eğri', 'منحنى', 'منحنی', 'Egri chiziq'],
    'Freehand': ['Sərbəst əl', 'От руки', 'Serbest çizim', 'رسم حر', 'طراحی آزاد', 'Erkin chizish'],
    'Shapes': ['Fiqurlar', 'Фигуры', 'Şekiller', 'أشكال', 'اشکال', 'Shakllar'],
    '3D Text': ['3D Mətn', '3D Текст', '3D Metin', 'نص 3D', 'متن 3D', '3D Matn'],
    'Push/pull': ['Çək / İtələ', 'Тяни/Толкай', 'İt/Çek', 'دفع/سحب', 'فشار/کشش', 'Tortish/Itarish'],
    'Push / Pull': ['Çək / İtələ', 'Тяни/Толкай', 'İt/Çek', 'دفع/سحب', 'فشار/کشش', 'Tortish/Itarish'],
    'Follow me': ['İzlə (Follow Me)', 'Ведение', 'Beni takip et', 'اتبعني', 'دنبال کردن', 'Ergashish'],
    'Paint': ['Boya / Material', 'Заливка', 'Boya', 'طلاء', 'رنگ‌آمیزی', 'Boʻyash'],
    'Offset': ['Ofset', 'Смещение', 'Ofset', 'إزاحة', 'آفست', 'Ofset'],
    'Divide': ['Böl', 'Разделить', 'Böl', 'تقسيم', 'تقسیم', 'Boʻlish'],
    'Loop cut': ['Halqa kəsiyi', 'Кольцевой разрез', 'Döngü kesimi', 'قطع حلقي', 'برش حلقه‌ای', 'Halqa kesimi'],
    'Set face angle': ['Üz bucağı', 'Угол грани', 'Yüzey açısı', 'زاوية الوجه', 'زاویه وجه', 'Yuza burchagi'],
    'Move': ['Köçür', 'Переместить', 'Taşı', 'تحريك', 'جابجایی', 'Koʻchirish'],
    'Rotate': ['Fırlat', 'Повернуть', 'Döndür', 'تدوير', 'چرخش', 'Aylantirish'],
    'Scale': ['Miqyasla', 'Масштаб', 'Ölçekle', 'تحجيم', 'مقیاس', 'Masshtab'],
    'Erase': ['Sil', 'Ластик', 'Silgi', 'ممحاة', 'پاک‌کن', 'Oʻchirgich'],
    'Eraser': ['Pozan', 'Ластик', 'Silgi', 'ممحاة', 'پاک‌کن', 'Oʻchirgich'],
    'Tape': ['Ölçü lenti', 'Рулетка', 'Şerit metre', 'شريط قياس', 'متر', 'Oʻlchagich'],
    'Tape measure': ['Ölçü lenti', 'Рулетка', 'Şerit metre', 'شريط قياس', 'متر', 'Oʻlchagich'],
    'Protractor': ['Transportir', 'Транспортир', 'İletki', 'منقلة', 'نقاله', 'Transportir'],
    'Dimension': ['Ölçü xətti', 'Размер', 'Ölçü', 'الأبعاد', 'اندازه‌گیری', 'Oʻlcham'],
    'Leader text': ['İzahlı yazı', 'Выноска', 'Açıklama metni', 'نص توضيحي', 'متن راهنما', 'Izohli matn'],
    'Group': ['Qrup', 'Группа', 'Grup', 'مجموعة', 'گروه', 'Guruh'],
    'Component': ['Komponent', 'Компонент', 'Bileşen', 'مكون', 'اجزا', 'Komponent'],
    'Explode': ['Parçala', 'Разбить', 'Patlat', 'تفكيك', 'تجزیه', 'Ajratish'],
    'Furnish': ['Mebel yerləşdir', 'Мебель', 'Mobilya', 'أثاث', 'مبلمان', 'Mebel'],
    'Solids': ['Həcmlər (Solid)', 'Твёрдые тела', 'Katılar', 'المجسمات', 'احجام', 'Jismlar'],
    'Union': ['Birləşdir', 'Объединить', 'Birleştir', 'اتحاد', 'ادغام', 'Birlashtirish'],
    'Subtract': ['Çıx (Kəs)', 'Вычесть', 'Çıkar', 'طرح', 'تفریق', 'Ayirish'],
    'Intersect': ['Kəsişdir', 'Пересечение', 'Kesiştir', 'تقاطع', 'تقاطع', 'Kesishma'],
    'Trim': ['Kəsib təmizlə', 'Обрезать', 'Kırp', 'قص', 'برش', 'Qirqish'],
    'Split': ['Böl', 'Разделить', 'Böl', 'تقسيم', 'تقسیم', 'Boʻlish'],
    'Soften edges…': ['Kənarları yumşalt…', 'Сгладить рёбра…', 'Kenarları yumuşat…', 'تنعيم الحواف…', 'نرم کردن لبه‌ها…', 'Qirralarni yumshatish…'],
    'Fur and hair': ['Xəz və tük', 'Мех и волосы', 'Kürk ve saç', 'فرو وشعر', 'خز و مو', 'Moʻyna va soch'],
    'Weld edges': ['Kənarları birləşdir', 'Сшить рёбра', 'Kenarları kaynakla', 'لحام الحواف', 'اتصال لبه‌ها', 'Qirralarni birlashtirish'],
    'Cut list…': ['Kəsim siyahısı…', 'Карта раскроя…', 'Kesim listesi…', 'قائمة القطع…', 'لیست برش…', 'Kesim roʻyxati…'],
    'Wood joint…': ['Taxta birləşməsi…', 'Столярное соединение…', 'Ahşap birleşim…', 'وصلة خشب…', 'اتصال چوب…', 'Yogʻoch birikma…'],
    'Variables…': ['Dəyişənlər…', 'Переменные…', 'Değişkenler…', 'المتغيرات…', 'متغیرها…', 'Oʻzgaruvchilar…'],
    'Flip along red': ['Qırmızı oxda çevir', 'Отразить по красной', 'Kırmızı eksende çevir', 'عكس على الأحمر', 'قرینه روی محور قرمز', 'Qizil oʻqda aylantirish'],
    'Flip along green': ['Yaşıl oxda çevir', 'Отразить по зелёной', 'Yeşil eksende çevir', 'عكس على الأخضر', 'قرینه روی محور سبز', 'Yashil oʻqda aylantirish'],
    'Flip along blue': ['Mavi oxda çevir', 'Отразить по синей', 'Mavi eksende çevir', 'عكس على الأزرق', 'قرینه روی محور آبی', 'Koʻk oʻqda aylantirish'],

    // Panel Headings, Style, Display & Entity Info
    'Outliner': ['Struktur (Outliner)', 'Структура', 'Anahat', 'الهيكل', 'ساختار', 'Tuzilma'],
    'Selections': ['Seçimlər', 'Выделения', 'Seçimler', 'التحديدات', 'انتخاب‌ها', 'Tanlovlar'],
    'Components': ['Komponentlər', 'Компоненты', 'Bileşenler', 'المكونات', 'اجزا', 'Komponentlar'],
    'Starter library': ['Hazır kitabxana', 'Стартовая библиотека', 'Başlangıç kütüphanesi', 'المكتبة الأساسية', 'کتابخانه آماده', 'Tayyor kutubxona'],
    'Entity info': ['Obyekt məlumatı', 'Данные объекта', 'Varlık bilgisi', 'معلومات العنصر', 'اطلاعات عنصر', 'Obyekt maʼlumoti'],
    'Colors': ['Rənglər', 'Цвета', 'Renkler', 'الألوان', 'رنگ‌ها', 'Ranglar'],
    'Materials': ['Materiallar', 'Материалы', 'Malzemeler', 'المواد', 'متریال‌ها', 'Materiallar'],
    'Lights': ['İşıqlar', 'Свет', 'Işıklar', 'الإضاءة', 'نورها', 'Chiroqlar'],
    'Tags': ['Teqlər', 'Теги', 'Etiketler', 'الوسوم', 'برچسب‌ها', 'Teglar'],
    'Add tag': ['Teq əlavə et', 'Добавить тег', 'Etiket ekle', 'إضافة وسم', 'افزودن برچسب', 'Teg qoʻshish'],
    'Surfaces': ['Səthlər', 'Поверхности', 'Yüzeyler', 'الأسطح', 'سطوح', 'Yuzalar'],
    'Reference pictures': ['İstinad şəkilləri', 'Референсы', 'Referans görseller', 'صور مرجعية', 'تصاویر مرجع', 'Namuna rasmlar'],
    'Nodes': ['Düyünlər (Nodes)', 'Ноды', 'Düğümler', 'العقد', 'گره‌ها', 'Tugunlar'],
    'Issues': ['Problemlər', 'Проблемы', 'Sorunlar', 'المشاكل', 'مشکلات', 'Muammolar'],
    'Attachments': ['Əlavələr', 'Вложения', 'Ekler', 'المرفقات', 'پیوست‌ها', 'Ilovalar'],
    'Add scene': ['Səhnə əlavə et', 'Добавить сцену', 'Sahne ekle', 'إضافة مشهد', 'افزودن صحنه', 'Sahna qoʻshish'],
    'New folder': ['Yeni qovluq', 'Новая папка', 'Yeni klasör', 'مجلد جديد', 'پوشه جدید', 'Yangi papka'],
    'Save selection…': ['Seçimi saxla…', 'Сохранить выделение…', 'Seçimi kaydet…', 'حفظ التحديد…', 'ذخیره انتخاب…', 'Tanlovni saqlash…'],
    'Radius': ['Radius', 'Радиус', 'Yarıçap', 'نصف القطر', 'شعاع', 'Radius'],
    'Segments': ['Seqmentlər', 'Сегменты', 'Segmentler', 'الأقسام', 'بخش‌ها', 'Segmentlar'],
    'Sides': ['Tərəflər', 'Стороны', 'Kenarlar', 'الأضلاع', 'اضلاع', 'Tomonlar'],
    'Length': ['Uzunluq', 'Длина', 'Uzunluk', 'الطول', 'طول', 'Uzunlik'],
    'Width': ['En', 'Ширина', 'Genişlik', 'العرض', 'عرض', 'Kenglik'],
    'Height': ['Hündürlük', 'Высота', 'Yükseklik', 'الارتفاع', 'ارتفاع', 'Balandlik'],
    'Depth': ['Dərinlik', 'Глубина', 'Derinlik', 'العمق', 'عمق', 'Chuqurlik'],
    'Extrude': ['Uzat (Extrude)', 'Выдавить', 'Uzat', 'بثق', 'اکسترود', 'Choʻzish'],
    'Area': ['Sahə', 'Площадь', 'Alan', 'المساحة', 'مساحت', 'Maydon'],
    'Volume': ['Həcm', 'Объём', 'Hacim', 'الحجم', 'حجم', 'Hajm'],
    'Total area': ['Ümumi sahə', 'Общая площадь', 'Toplam alan', 'المساحة الكلية', 'مساحت کل', 'Umumiy maydon'],
    'Shaded': ['Kölgəli', 'Тонированный', 'Gölgeli', 'مظلل', 'سایه‌دار', 'Soyali'],
    'Wireframe': ['Karkas (Wireframe)', 'Каркас', 'Tel kafes', 'إطار سلكي', 'سیمی', 'Karkas'],
    'Hidden line': ['Gizli xətt', 'Скрытые линии', 'Gizli çizgi', 'خط مخفي', 'خط مخفی', 'Yashirin chiziq'],
    'X-ray': ['Rentgen (X-ray)', 'Рентген', 'X-ray', 'أشعة سينية', 'اشعه ایکس', 'Rentgen'],
    'Show edges': ['Kənarları göstər', 'Показать рёбра', 'Kenarları göster', 'إظهار الحواف', 'نمایش لبه‌ها', 'Qirralarni koʻrsatish'],
    'Shadows': ['Kölgələr', 'Тени', 'Gölgeler', 'الظلال', 'سایه‌ها', 'Soyalar'],
    'Sun shadows': ['Günəş kölgələri', 'Солнечные тени', 'Güneş gölgeleri', 'ظلال الشمس', 'سایه‌های خورشید', 'Quyosh soyalari'],
    'Show section planes': ['Kəsik müstəvilərini göstər', 'Плоскости сечения', 'Kesit düzlemlerini göster', 'إظهار مستويات المقطع', 'نمایش صفحات برش', 'Kesim tekisliklari'],
    'Show section cuts': ['Kəsikləri göstər', 'Показать сечения', 'Kesitleri göster', 'إظهار المقاطع', 'نمایش برش‌ها', 'Kesimlarni koʻrsatish'],
    'Soft edges dashed': ['Yumşaq kənarlar qırıq', 'Сглаженные пунктиром', 'Yumuşak kenarlar kesikli', 'حواف ناعمة متقطعة', 'لبه‌های نرم خط‌چین', 'Yumshoq qirralar uzuq'],
    'Floor grid': ['Döşəmə şəbəkəsi', 'Сетка пола', 'Zemin ızgarası', 'شبكة الأرضية', 'شبکه کف', 'Pol toʻri'],
    'Edges': ['Kənarlar', 'Рёбра', 'Kenarlar', 'الحواف', 'لبه‌ها', 'Qirralar'],
    'Faces': ['Üzlər', 'Грани', 'Yüzeyler', 'الأوجه', 'وجوه', 'Yuzalar'],
    'Display': ['Görünüş', 'Отображение', 'Görünüm', 'العرض', 'نمایش', 'Koʻrinish'],
    'Sun': ['Günəş', 'Солнце', 'Güneş', 'الشمس', 'خورشید', 'Quyosh'],
    'Date': ['Tarix', 'Дата', 'Tarih', 'التاريخ', 'تاریخ', 'Sana'],
    'Time': ['Saat', 'Время', 'Saat', 'الوقت', 'زمان', 'Vaqt'],
    'Latitude': ['Enlik', 'Широта', 'Enlem', 'خط العرض', 'عرض جغرافیایی', 'Kenglik'],
    'Longitude': ['Uzunluq dairəsi', 'Долгота', 'Boylam', 'خط الطول', 'طول جغرافیایی', 'Uzunlik'],
    'Play': ['Oynat', 'Воспроизвести', 'Oynat', 'تشغيل', 'پخش', 'Ijro'],
    'Scene tabs': ['Səhnə tabları', 'Вкладки сцен', 'Sahne sekmeleri', 'تبويبات المشاهد', 'زبانه‌های صحنه', 'Sahna yorliqlari'],
    'Start modeling': ['Modelləməyə başla', 'Начать моделирование', 'Modellemeye başla', 'ابدأ النمذجة', 'شروع مدل‌سازی', 'Modellashtirishni boshlash'],
    'Take the tour': ['Tura bax', 'Пройти тур', 'Tura katıl', 'خذ جولة', 'شروع راهنما', 'Sayohatni boshlash'],
    'Skip the tour': ['Turu keç', 'Пропустить тур', 'Turu atla', 'تخطي الجولة', 'رد کردن راهنما', 'Oʻtkazib yuborish'],
    'Try a sample file': ['Nümunə faylı aç', 'Открыть пример', 'Örnek dosya dene', 'جرب ملفاً نموذجياً', 'امتحان فایل نمونه', 'Namuna faylni ochish'],

    // Status Bar & VCB
    'Value': ['Ölçü', 'Значение', 'Değer', 'القيمة', 'مقدار', 'Qiymat'],
    'Distance': ['Məsafə', 'Расстояние', 'Mesafe', 'المسافة', 'فاصله', 'Masofa'],
    'Dimensions': ['Ölçülər', 'Размеры', 'Boyutlar', 'الأبعاد', 'ابعاد', 'Oʻlchamlar'],
    'Snap': ['Tutma', 'Привязка', 'Yakalama', 'التقاط', 'اسنپ', 'Bogʻlash'],
    'Collide': ['Toqquşma', 'Столкновение', 'Çarpışma', 'تصادم', 'برخورد', 'Toʻqnashuv'],
    'Keys: Push-pull': ['Düymələr: SketchUp', 'Клавиши: SketchUp', 'Tuşlar: SketchUp', 'المفاتيح: SketchUp', 'کلیدها: SketchUp', 'Tugmalar: SketchUp'],
    'Keys: Modeler': ['Düymələr: Blender', 'Клавиши: Blender', 'Tuşlar: Blender', 'المفاتيح: Blender', 'کلیدها: Blender', 'Tugmalar: Blender'],
    'Screen: Hybrid': ['Ekran: Hybrid', 'Экран: Hybrid', 'Ekran: Hybrid', 'الشاشة: Hybrid', 'صفحه: Hybrid', 'Ekran: Hybrid'],
    'Screen: Advanced': ['Ekran: Advanced', 'Экран: Advanced', 'Ekran: Advanced', 'الشاشة: Advanced', 'صفحه: Advanced', 'Ekran: Advanced'],
    'Screen: Minimal': ['Ekran: Minimal', 'Экран: Minimal', 'Ekran: Minimal', 'الشاشة: Minimal', 'صفحه: Minimal', 'Ekran: Minimal'],
    'Screen': ['Ekran', 'Экран', 'Ekran', 'الشاشة', 'صفحه', 'Ekran'],
    'Screen: all the tools, or the scene and Dravo AI only (Alt+M)': ['Ekran: bütün alətlər, ya da yalnız səhnə və Dravo AI (Alt+M)', 'Экран: все инструменты или только сцена и Dravo AI (Alt+M)', 'Ekran: tüm araçlar ya da yalnızca sahne ve Dravo AI (Alt+M)', 'الشاشة: كل الأدوات، أو المشهد و Dravo AI فقط (Alt+M)', 'صفحه: همهٔ ابزارها، یا فقط صحنه و Dravo AI (Alt+M)', 'Ekran: barcha asboblar yoki faqat sahna va Dravo AI (Alt+M)'],
    'Units': ['Vahidlər', 'Единицы', 'Birimler', 'الوحدات', 'واحدها', 'Birliklar'],

    // Custom Dravo Studios & Actions
    'Create': ['Yarat', 'Создать', 'Oluştur', 'إنشاء', 'ایجاد', 'Yaratish'],
    'Apply': ['Tətbiq et', 'Применить', 'Uygula', 'تطبيق', 'اعمال', 'Qoʻllash'],
    'Cancel': ['Ləğv et', 'Отмена', 'İptal', 'إلغاء', 'لغو', 'Bekor qilish'],
    'Done': ['Hazır', 'Готово', 'Tamam', 'تم', 'انجام شد', 'Tayyor'],
    'Clear': ['Təmizlə', 'Очистить', 'Temizle', 'مسح', 'پاک کردن', 'Tozalash'],
    'Remove': ['Sil', 'Удалить', 'Kaldır', 'إزالة', 'حذف', 'Olib tashlash'],
    'Run': ['İcra et', 'Выполнить', 'Çalıştır', 'تشغيل', 'اجرا', 'Bajarish'],
    'Confirm Profile': ['Profili təsdiqlə', 'Подтвердить профиль', 'Profili onayla', 'تأكيد الشكل', 'تایید پروفیل', 'Profilni tasdiqlash'],
    'Confirm & Apply to 3D': ['Təsdiqlə və 3D-yə tətbiq et', 'Применить в 3D', 'Onayla ve 3D uygula', 'تأكيد وتطبيق على 3D', 'تایید و اعمال در 3D', 'Tasdiqlash va 3D qoʻllash'],
    'Edit Face (2D Studio)': ['Üzü redaktə et (2D Studiya)', 'Редактор грани (2D)', 'Yüzeyi düzenle (2D)', 'تحرير الوجه (2D)', 'ویرایش وجه (2D)', 'Yuzani tahrirlash (2D)'],
    'Follow-Me · 2D Profile': ['Follow-Me · 2D Profil', 'Ведение · 2D Профиль', 'Follow-Me · 2D Profil', 'اتبعني · شكل 2D', 'دنبال کردن · پروفیل 2D', 'Follow-Me · 2D Profil'],
    'Face Studio · Isolated 2D Editor': ['Face Studio · İzolə 2D Redaktor', 'Face Studio · 2D Редактор грани', 'Face Studio · 2D Yüzey Editörü', 'استوديو الوجه · محرر 2D', 'استودیو وجه · ویرایشگر 2D', 'Face Studio · 2D Yuza Muharriri'],
    'Edit Shape': ['Formanı dəyiş', 'Изменить форму', 'Şekli düzenle', 'تعديل الشكل', 'ویرایش شکل', 'Shaklni oʻzgartirish'],
    'Sweep Path (Enter)': ['Yol boyu çək (Enter)', 'Провести по пути (Enter)', 'Yol boyunca uzat (Enter)', 'سحب على المسار (Enter)', 'اجرا روی مسیر (Enter)', 'Yoʻl boʻylab tortish (Enter)'],
    'Window': ['Pəncərə', 'Окно', 'Pencere', 'نافذة', 'پنجره', 'Oyna'],
    '2 Windows': ['2 Pəncərə', '2 Окна', '2 Pencere', 'نافذتان', '۲ پنجره', '2 Oyna'],
    'Door': ['Qapı', 'Дверь', 'Kapı', 'باب', 'درب', 'Eshik'],
    'Arch': ['Tağ', 'Арка', 'Kemer', 'قوس', 'طاق', 'Arka'],
    '3×2 Grid': ['3×2 Şəbəkə', 'Сетка 3×2', '3×2 Izgara', 'شبكة 3×2', 'شبکه ۳×۲', '3×2 Toʻr'],
    'Frame': ['Çərçivə', 'Рамка', 'Çerçeve', 'إطار', 'قاب', 'Ramka'],
    'Crown': ['Karniz', 'Карниз', 'Korniş', 'كرنيش', 'قرنیز', 'Karniz'],
    'Baseboard': ['Plintus', 'Плинтус', 'Süpürgelik', 'وزرة', 'قرنیز کف', 'Plintus'],
    'Pipe': ['Boru', 'Труба', 'Boru', 'أنبوب', 'لوله', 'Quvur'],

    // Material Categories
    'Metal': ['Metal', 'Металл', 'Metal', 'معدن', 'فلز', 'Metall'],
    'Glass': ['Şüşə', 'Стекло', 'Cam', 'زجاج', 'شیشه', 'Shisha'],
    'Wood': ['Taxta', 'Дерево', 'Ahşap', 'خشب', 'چوب', 'Yogʻoch'],
    'Concrete': ['Beton', 'Бетон', 'Beton', 'خرسانة', 'بتن', 'Beton'],
    'Brick': ['Kərpic', 'Кирпич', 'Tuğla', 'طوب', 'آجر', 'Gʻisht'],
    'Finish': ['Üzlük / Suvaq', 'Отделка', 'Kaplama', 'تشطيب', 'نما و گچ', 'Pardoz'],
    'Tile': ['Kafel / Metlax', 'Плитка', 'Seramik', 'بلاط', 'کاشی', 'Kafel'],
    'Stone': ['Daş / Mərmər', 'Камень', 'Taş', 'حجر', 'سنگ', 'Tosh'],
    'Plastic & Fabric': ['Plastik və Parça', 'Пластик и ткань', 'Plastik ve Kumaş', 'بلاستيك وقماش', 'پلاستیک و پارچه', 'Plastik va mato'],
    'Ground': ['Torpaq / Ot', 'Земля', 'Zemin', 'أرضية', 'زمین', 'Yer'],
    'Roofing': ['Dam örtüyü', 'Кровля', 'Çatı', 'أسقف', 'سقف', 'Tom'],
    'Siding': ['Üzlük taxta', 'Сайдинг', 'Cephe kaplama', 'كسوة', 'سایدینگ', 'Qoplama'],

    // Export & Print
    'Image of the view (.png)': ['Görünüş şəkli (.png)', 'Изображение вида (.png)', 'Görünüm resmi (.png)', 'صورة المنظور (.png)', 'تصویر نما (.png)', 'Koʻrinish rasmi (.png)'],
    'Image at twice the size (.png)': ['2x keyfiyyətli şəkil (.png)', 'Изображение 2x (.png)', '2x boyutlu resim (.png)', 'صورة بدقة مضاعفة (.png)', 'تصویر ۲ برابر (.png)', '2x oʻlchamli rasm (.png)'],
    'Print the view…': ['Görünüşü çap et…', 'Печать вида…', 'Görünümü yazdır…', 'طباعة المنظور…', 'چاپ نما…', 'Koʻrinishni chop etish…'],
    'PDF…': ['PDF…', 'PDF…', 'PDF…', 'PDF…', 'PDF…', 'PDF…'],
    'Render a picture…': ['Şəkil render et…', 'Рендер картинки…', 'Görüntü render et…', 'تصيير صورة…', 'رندر تصویر…', 'Rasm render qilish…'],
    'Render video…': ['Video render et…', 'Рендер видео…', 'Video render et…', 'تصيير فيديو…', 'رندر ویدیو…', 'Video render qilish…'],
    'Search': ['Axtar', 'Поиск', 'Ara', 'بحث', 'جستجو', 'Qidirish'],
    'Theme': ['Tema', 'Тема', 'Tema', 'السمة', 'تم', 'Mavzu'],
    'Language': ['Dil', 'Язык', 'Dil', 'اللغة', 'زبان', 'Til'],
    'Color': ['Rəng', 'Цвет', 'Renk', 'اللون', 'رنگ', 'Rang'],
    'Paper (light)': ['Açıq (Light)', 'Светлая', 'Açık', 'فاتح', 'روشن', 'Yorugʻ'],
    'Model (dark)': ['Tünd (Dark)', 'Тёмная', 'Koyu', 'داكن', 'تاریک', 'Qorongʻi'],
  };

  const LOWER_MAP = new Map();
  for (const [en, vals] of Object.entries(DICT)) {
    LOWER_MAP.set(en.toLowerCase(), { en, vals });
  }

  const LANG_INDEX = { az: 0, ru: 1, tr: 2, ar: 3, fa: 4, uz: 5 };
  const origText = new WeakMap();
  const origAttrs = new WeakMap();

  // The page's language is the server's choice (?lang=, cookie cc_lang; serve.mjs pageLocale): this translator only
  // covers English text the page printed before the catalog (app strings already come in that language).
  function getSavedLang() {
    const page = String(document.documentElement.getAttribute('lang') || '').split('-')[0];
    if (LANGS.some((l) => l.code === page)) return page;
    try {
      const saved = localStorage.getItem('dravo-lang');
      if (saved && LANGS.some((l) => l.code === saved)) return saved;
    } catch {}
    return 'az';
  }

  let currentLang = getSavedLang();
  const pageLang = currentLang;   // the language the server wrote the page in (its texts are in PAGE)
  let translating = false;

  // the base app's own words for what its markup says in English (serve.mjs pageTexts): after Dravo's dictionary
  let PAGE = {};
  try { PAGE = JSON.parse(document.getElementById('dravo-page-text')?.textContent || '{}'); } catch {}
  const pageText = (s) => (Object.prototype.hasOwnProperty.call(PAGE, s) ? PAGE[s] : null);

  function translateStr(enStr, lang) {
    if (!enStr || lang === 'en') return enStr;
    const trimmed = enStr.trim();
    if (!trimmed) return enStr;
    const idx = LANG_INDEX[lang];
    if (idx === undefined) return enStr;

    // 1. Exact match
    const hit = LOWER_MAP.get(trimmed.toLowerCase());
    if (hit && hit.vals[idx]) return enStr.replace(trimmed, hit.vals[idx]);
    const own = lang === pageLang ? pageText(trimmed) : null;
    if (own) return enStr.replace(trimmed, () => own);

    // 2. Match phrase with trailing shortcut like "Rectangle (R)" or "Save (Ctrl+S)"
    const mParen = trimmed.match(/^(.+?)\s*(\([^)]+\))$/);
    if (mParen) {
      const h2 = LOWER_MAP.get(mParen[1].trim().toLowerCase());
      if (h2 && h2.vals[idx]) return enStr.replace(trimmed, `${h2.vals[idx]} ${mParen[2]}`);
    }

    // 3. Match phrase with trailing ellipsis
    if (trimmed.endsWith('...') || trimmed.endsWith('…')) {
      const base = trimmed.replace(/(?:\.\.\.|…)$/, '').trim();
      const h3 = LOWER_MAP.get(base.toLowerCase());
      if (h3 && h3.vals[idx]) return enStr.replace(trimmed, `${h3.vals[idx]}…`);
    }

    return enStr;
  }

  function translateTextNode(node) {
    if (!node || node.nodeType !== 3) return;
    const parent = node.parentElement;
    if (!parent || ['SCRIPT', 'STYLE', 'TEXTAREA', 'CODE', 'PRE'].includes(parent.tagName)) return;
    if (parent.closest?.('.sg-lang-select')) return;
    if (!origText.has(node)) {
      const raw = node.nodeValue || '';
      if (!raw.trim()) return;
      origText.set(node, raw);
    }
    const base = origText.get(node);
    const next = translateStr(base, currentLang);
    if (node.nodeValue !== next) node.nodeValue = next;
  }

  function translateAttrs(el) {
    if (!el || el.nodeType !== 1 || el.classList?.contains('sg-lang-select')) return;
    let saved = origAttrs.get(el);
    for (const attr of ['title', 'placeholder', 'aria-label']) {
      if (!el.hasAttribute(attr)) continue;
      if (!saved) { saved = {}; origAttrs.set(el, saved); }
      if (saved[attr] === undefined) saved[attr] = el.getAttribute(attr);
      const next = translateStr(saved[attr], currentLang);
      if (el.getAttribute(attr) !== next) el.setAttribute(attr, next);
    }
  }

  function walkAndTranslate(root) {
    if (!root) return;
    translating = true;
    try {
      if (root.nodeType === 3) {
        translateTextNode(root);
        return;
      }
      if (root.nodeType !== 1 || root.classList?.contains('sg-lang-select')) return;
      translateAttrs(root);
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
      let cur;
      while ((cur = walker.nextNode())) {
        if (cur.nodeType === 3) translateTextNode(cur);
        else if (cur.nodeType === 1 && !cur.classList?.contains('sg-lang-select')) translateAttrs(cur);
      }
    } finally {
      translating = false;
    }
  }

  function applyLanguage(code) {
    currentLang = LANGS.some((l) => l.code === code) ? code : 'az';
    try { localStorage.setItem('dravo-lang', currentLang); } catch {}
    document.documentElement.setAttribute('lang', currentLang);
    // Keep strict LTR layout for all languages (including AR and FA)
    document.documentElement.setAttribute('dir', 'ltr');
    if (document.title) {
      document.title = document.title.replace(/\s*\|\s*CadCraft/gi, '').replace(/ModelCraft|CadCraft/gi, 'Dravo');
    }

    walkAndTranslate(document.body);
    const sel = document.querySelector('.sg-lang-select');
    if (sel && sel.value !== currentLang) sel.value = currentLang;
    window.dispatchEvent(new CustomEvent('dravo-lang-change', { detail: { lang: currentLang } }));
  }

  function mountLangSwitcher() {
    const controls = document.querySelector('.sg-quick-controls');
    if (!controls || controls.querySelector('.sg-lang-select')) return;

    const sel = document.createElement('select');
    sel.className = 'sg-lang-select';
    sel.title = 'Language / Dil';
    sel.setAttribute('aria-label', 'Language');
    for (const l of LANGS) {
      const opt = document.createElement('option');
      opt.value = l.code;
      opt.textContent = `${l.short} · ${l.name}`;
      sel.appendChild(opt);
    }
    sel.value = currentLang;
    sel.addEventListener('change', () => {
      // one language system: the choice goes to the server (cookie cc_lang) and the page loads again in it
      const code = sel.value;
      try { localStorage.setItem('dravo-lang', code); } catch {}
      document.cookie = 'cc_lang=' + encodeURIComponent(code) + '; path=/; SameSite=Lax; max-age=31536000';
      location.reload();
    });
    controls.prepend(sel);
  }

  function boot() {
    mountLangSwitcher();
    applyLanguage(currentLang);

    setTimeout(() => { mountLangSwitcher(); walkAndTranslate(document.body); }, 350);
    setTimeout(() => { mountLangSwitcher(); walkAndTranslate(document.body); }, 1100);

    const mo = new MutationObserver((mutations) => {
      if (translating) return;
      for (const m of mutations) {
        if (m.type === 'characterData' && m.target) {
          // If app updated dynamic text (e.g. panel grip or status), capture new English base if different
          const raw = m.target.nodeValue || '';
          if (raw.trim() && LOWER_MAP.has(raw.trim().toLowerCase())) {
            origText.set(m.target, raw);
            walkAndTranslate(m.target);
          }
        }
        for (const n of m.addedNodes) {
          walkAndTranslate(n);
        }
      }
    });
    mo.observe(document.body, { childList: true, subtree: true, characterData: true });
  }

  window.dravoI18n = {
    setLang: applyLanguage,
    getLang: () => currentLang,
    langs: LANGS,
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
