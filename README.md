# Cafe POS

ระบบขายหน้าร้านกาแฟ (ภาษาไทย) ไฟล์เดียว `index.html`

- ขายหน้าร้าน เลือกตัวเลือกเครื่องดื่ม (ขนาด ความหวาน ท็อปปิ้ง)
- ชำระเงินพร้อม QR พร้อมเพย์
- คิวบาริสต้า
- ประวัติบิล รายงานยอดขาย
- จัดการเมนูและสต็อก

## การเก็บข้อมูล

ข้อมูลเก็บในเบราว์เซอร์ของเครื่องที่เปิด (localStorage) เท่านั้น

## เปิดใช้งาน

ดาวน์โหลด `index.html` แล้วเปิดในเบราว์เซอร์ หรือเปิด GitHub Pages
(Settings → Pages → Branch: `main` / root)

## หมายเหตุ

`index.html` คือเวอร์ชันจาก Claude artifact “Cafe POS” (11 พ.ย. 2026)

## เวอร์ชัน Google Apps Script (`apps-script/`)

เวอร์ชันนี้เก็บข้อมูลใน Google Sheet และลูกค้าสั่งจากโต๊ะได้ด้วยการสแกน QR

- `Code.gs` คือฝั่งเซิร์ฟเวอร์ ใช้ชีต Settings, Menu และ Orders คำนวณราคาที่เซิร์ฟเวอร์ ตัดสต็อกอัตโนมัติ และคืนสต็อกเมื่อยกเลิกบิล
- `Index.html` คือหน้า POS สำหรับพนักงาน ต้องเข้าด้วย PIN
- `Order.html` คือหน้าสั่งของลูกค้า เปิดผ่านลิงก์ `?t=<เลขโต๊ะ>`
- `Kitchen.html` คือจอครัว/บาริสต้า เปิดผ่านลิงก์ `?view=kds` ใส่ PIN เดียวกับ POS

V3: สะสมแต้ม (ชีต Members ใส่เบอร์ตอนเก็บเงิน), ปิดยอดรายวัน (ปุ่มในหน้ารายงาน บันทึกลงชีต Closes), จอครัวแยก

ใช้งานจริง: https://script.google.com/macros/s/AKfycbwdAGn0HjS53mNOiekgqmEoIZ4CRgnL__660uh_QODEjp6c4p9qSeNanXhAdJYHCQBudw/exec
ลิงก์ลูกค้า: https://thampofficial.github.io/cafePOS/order.html?t=<เลขโต๊ะ>
(`order.html` ส่งต่อไปที่ Apps Script ถ้า deploy ใหม่แล้วลิงก์เปลี่ยน ให้แก้ตัวแปร `APP` ใน `order.html`)

พิมพ์ QR ประจำโต๊ะ: https://thampofficial.github.io/cafePOS/qr.html (เลือกช่วงเลขโต๊ะ ใส่ชื่อร้าน แล้วกดพิมพ์ หน้า A4 ละ 4 โต๊ะ)

### ติดตั้ง

1. สร้าง Google Sheet ใหม่ แล้วไปที่ ส่วนขยาย → Apps Script
2. วางเนื้อหา `Code.gs` ลงในไฟล์ Code.gs จากนั้นกด + → HTML สร้างไฟล์ชื่อ `Index` และ `Order` แล้ววางเนื้อหาจากไฟล์ที่ชื่อตรงกัน
3. เลือกฟังก์ชัน `setup` กด Run แล้วอนุญาตสิทธิ์ ระบบจะสร้างชีตพร้อมเมนูตัวอย่าง
4. Deploy → New deployment → Web app
   - Execute as: **Me**
   - Who has access: **Anyone**
5. เปิดลิงก์ที่ได้แล้วใส่ PIN `1234` เปลี่ยน PIN ทันที จากนั้นใส่เลขพร้อมเพย์ และพิมพ์ QR ประจำโต๊ะจากหน้าตั้งค่า

ทุกครั้งที่แก้โค้ด ให้ไปที่ Deploy → Manage deployments → New version ลิงก์จะยังเป็นลิงก์เดิม QR ที่ติดโต๊ะไว้จึงใช้ต่อได้
