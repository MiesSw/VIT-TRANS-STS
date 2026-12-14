/* =============================================================================
   shared/menu.js — DANH SÁCH CHỨC NĂNG (MENU) DUY NHẤT của cả 2 phần mềm.

   Đây là NƠI DUY NHẤT khai báo thanh menu trên cùng. Cả 2 nơi đều đọc từ đây:
     • app.js (phần Lương)            → dựng TOP_NAV từ VT_MENU
     • van-don/menu-vd.js (Vận đơn)   → dựng HTML thanh menu từ VT_MENU
   Thêm / đổi tên / bỏ 1 chức năng: SỬA Ở ĐÂY, không sửa menu ở chỗ khác.

   Cách khai báo 1 mục (item):
     key      tên định danh duy nhất của chức năng (không trùng, không đổi tuỳ tiện)
     label    chữ hiện trên menu
     icon     tên icon bên app Lương (bộ Lucide trong app.js)
     section  mục thuộc app LƯƠNG — mở bằng app.js (index.html?section=<section>)
     vd       mục thuộc app VẬN ĐƠN — chuỗi truy vấn của van-don/index.html (VD 'view=orders')
     adminOnly  chỉ Admin thấy
   Riêng mục Vận đơn (có vd) cần thêm các trường mà JS của van-don dùng:
     vdId     id của nút (navBtnOrders, tabbtn-onboarding…) — script.js tìm theo id này
     perm     quyền cần có để hiện (data-perm), nếu khác mặc định
     title    gợi ý khi rê chuột
     target   (mục con của màn hình Nhà thầu) id panel cần mở
     active   mục đang sáng sẵn lúc mở trang
   KHÔNG đổi vdId / target / perm nếu không sửa van-don/script.js tương ứng.

   File này chỉ chứa dữ liệu thuần (không có logic) và phải nạp TRƯỚC app.js
   và TRƯỚC van-don/script.js. Kiểm tra bằng:  node kiem_tra_web.js
   ============================================================================= */
(function(){
  'use strict';
  window.VT_MENU = [
    { id:'home', label:'Tổng quan', icon:'home', section:'home' },
    // 14/12/2026 (người dùng yêu cầu): gom theo MODULE — mọi việc liên quan tính lương vào 1 module,
    // Đơn hàng + quản lý nhà cung cấp vào 1 module, hồ sơ gốc (lái xe, xe, khách hàng) vào Danh mục.
    { id:'tinhluong', label:'Tính lương', icon:'wallet', items:[
      { key:'trips',          label:'Lịch lái xe',        icon:'truck',         section:'trips' },
      { key:'kyluong',        label:'Kỳ lương',           icon:'calendarCheck', section:'kyluong' },
      { key:'payroll',        label:'Bảng lương',         icon:'wallet',        section:'payroll' },
      { key:'allowanceUsage', label:'Chấm công phụ cấp',  icon:'clipboard',     section:'allowanceUsage' },
      { key:'fuel',           label:'Nhiên liệu xe',      icon:'fuel',          section:'fuel' },
      { key:'deductions',     label:'Khấu trừ lái xe',    icon:'minusCircle',   section:'deductions' },
      { key:'cfg-customers',  label:'Lương theo dự án',   icon:'building',      section:'cfg-customers' },
      { key:'cfg-routes',     label:'Lương theo tuyến',   icon:'route',         section:'cfg-routes' },
      { key:'cfg-allowance',  label:'Phụ cấp',            icon:'coins',         section:'cfg-allowance' },
      { key:'cfg-bangcong',   label:'Mẫu bảng công',      icon:'sheet',         section:'cfg-bangcong' },
    ]},
    { id:'nhacungcap', label:'Nhà cung cấp', icon:'fileText', items:[
      { key:'orders', label:'Đơn hàng', icon:'clipboard', vd:'view=orders',
        vdId:'navBtnOrders', perm:'orders.view', title:'Đơn Hàng', active:true },
      { key:'onboarding', label:'Nhà cung cấp', icon:'fileText', vd:'view=contractors&tab=onboarding&scope=contractors',
        vdId:'tabbtn-onboarding', target:'panel-onboarding', perm:'contractors.view', title:'Quản Lý Hợp Đồng', active:true },
      { key:'reconciliation', label:'Quản lý bảng kê', icon:'sheet', vd:'view=contractors&tab=reconciliation&scope=contractors',
        vdId:'tabbtn-reconciliation', target:'panel-reconciliation', perm:'reconciliations.view', title:'Quản Lý Bảng Kê' },
      { key:'documents', label:'Quản lý tài liệu', icon:'fileText', vd:'view=contractors&tab=documents&scope=contractors',
        vdId:'tabbtn-documents', target:'panel-documents', perm:'reconciliations.view', title:'Quản Lý Tài Liệu (hồ sơ gửi đi)' },
      { key:'leads', label:'Tìm kiếm nhà thầu', icon:'search', vd:'view=contractors&tab=leads&scope=contractors',
        vdId:'tabbtn-leads', target:'panel-leads', perm:'contractors.view', title:'Tìm Kiếm Nhà Thầu (nhà thầu tiềm năng)' },
    ]},
    { id:'danhmuc', label:'Danh mục', icon:'building', items:[
      { key:'cfg-drivers',   label:'Lái xe',     icon:'idCard',   section:'cfg-drivers' },
      { key:'cfg-vehicles',  label:'Xe',         icon:'bus',      section:'cfg-vehicles' },
      { key:'customers', label:'Khách hàng', icon:'building', vd:'view=customers&scope=customers',
        vdId:'navBtnCustomers', perm:'customers.view', title:'Khách Hàng' },
    ]},
    { id:'quantri', label:'Quản trị', icon:'shield', items:[
      // Tài khoản & phân quyền quản lý ở app Vận đơn (kho chung).
      { key:'admin', label:'Tài khoản & phân quyền', icon:'userCog', vd:'view=admin&scope=admin', adminOnly:true,
        vdId:'navBtnAdmin', perm:'admin', title:'Quản Trị' },
      { key:'audit', label:'Lịch sử thay đổi', icon:'history', section:'audit', adminOnly:true },
      { key:'guide', label:'Hướng dẫn sử dụng', icon:'help', section:'guide' },
    ]},
  ];
})();
