/* =============================================================================
   shared/config.js — ĐỊA CHỈ + KHOÁ KHO DỮ LIỆU (Supabase) — nơi DUY NHẤT.
   Cả app Lương (app.js) lẫn app Vận đơn (van-don/script.js) đọc từ đây.
   Đổi kho / đổi khoá: chỉ sửa ở file này.

   supabaseKey là khoá "anon" — vốn công khai theo thiết kế của Supabase; dữ liệu
   được bảo vệ bởi RLS + đăng nhập ở phía database, không phải bởi việc giấu khoá.
   TUYỆT ĐỐI không dán khoá service_role vào đây.

   Phải nạp TRƯỚC app.js và TRƯỚC van-don/script.js. Kiểm tra: node kiem_tra_web.js
   ============================================================================= */
window.VT_CONFIG = {
  supabaseUrl: 'https://xebjspjnitwicgefcxnk.supabase.co',
  supabaseKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhlYmpzcGpuaXR3aWNnZWZjeG5rIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODc4ODA1MzIsImV4cCI6MjEwMzQ1NjUzMn0.uBEroZifzLIkXhPyZN6zm4WrQFweY7OM9JvqG_PxTFo',
};
