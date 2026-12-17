/* =============================================================================
   shared/chatbot.js — TRỢ LÝ (chatbot) nổi ở góc phải dưới, dùng chung cho cả 2 app.

   Cách hoạt động:
     • Giao diện + vòng lặp công cụ chạy ở trình duyệt. Mỗi lượt hỏi gọi Edge Function `vt-chat`
       (supabase/functions/vt-chat) — nơi DUY NHẤT giữ khoá Claude. KHÔNG bao giờ để khoá API ở đây.
     • Khi Claude muốn tra dữ liệu / mở trang, hàm trả về yêu cầu dùng công cụ; công cụ chạy NGAY Ở ĐÂY
       trên dữ liệu app đang có (đã lọc theo quyền của người đăng nhập), rồi gửi kết quả lên lại.
     • Chatbot KHÔNG tự lưu/xoá dữ liệu. "Thêm chuyến/khấu trừ" chỉ mở form điền sẵn — người dùng đọc lại
       và tự bấm Lưu (mọi kiểm tra của app như kỳ đã chốt vẫn chạy).
     • App Lương có window.VT_APP (xem app.js, mục "CẦU NỐI CHO CHATBOT") nên có đủ công cụ tra cứu.
       App Vận đơn chưa có cầu nối → chatbot chỉ trả lời + mở trang.

   Thêm/sửa công cụ: sửa mảng TOOLS bên dưới (định nghĩa + hàm chạy nằm cạnh nhau). Hàm Edge Function
   không cần deploy lại, vì định nghĩa công cụ do trang này gửi lên.
   Phải nạp SAU shared/config.js, shared/menu.js và app.js. Kiểm tra: node kiem_tra_web.js
   ============================================================================= */
(function(){
  'use strict';
  if(window.__VT_CHATBOT__) return;
  window.__VT_CHATBOT__ = true;
  const CFG = window.VT_CONFIG;
  if(!CFG || !CFG.supabaseUrl) return;

  const ENDPOINT = CFG.supabaseUrl.replace(/\/+$/, '') + '/functions/v1/vt-chat';
  const STORE_KEY = 'vittrans-chatbot-v1';
  const AUTH_KEY = 'vittrans-auth';
  const MAX_STEPS = 8;            // số lượt gọi Claude tối đa cho 1 câu hỏi (chống lặp vô hạn)
  const MAX_HISTORY = 50;         // quá số này thì tự bắt đầu cuộc mới (máy chủ nhận tối đa 60)
  const MAX_TOOL_CHARS = 14000;   // cắt kết quả công cụ quá dài
  // Thư mục gốc của web\ (suy ra từ đường dẫn file này: <gốc>/shared/chatbot.js)
  const ROOT = (function(){
    try{
      const s = document.currentScript && document.currentScript.src;
      if(s) return s.replace(/shared\/chatbot\.js(\?.*)?$/, '');
    }catch(e){}
    return new URL('../', location.href).href;
  })();

  const APP = () => window.VT_APP || null;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const num = v => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
  const money = n => Math.round(num(n)).toLocaleString('vi-VN') + 'đ';
  const norm = s => String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');

  /* ============================== CÔNG CỤ ============================== */
  // Mỗi công cụ: name, description (Claude đọc), input_schema, run(input) → đối tượng JSON trả về cho Claude.
  // needs: 'app' = chỉ có ở app Lương (cần VT_APP); perm = quyền phân hệ Lương cần có.
  function menuItems(){
    const out = [];
    (window.VT_MENU || []).forEach(m => {
      if(m.items) m.items.forEach(it => out.push(Object.assign({ group: m.label }, it)));
      else out.push(Object.assign({ group: '' }, m));
    });
    return out.map(it => Object.assign({}, it, { key: it.key || it.id }));
  }
  function needPerm(action){
    const a = APP();
    if(!a) return 'Chức năng này chỉ có ở phần mềm Lương.';
    if(a.payrollReady() && !a.canPayroll(action)) return 'Tài khoản này chưa được cấp quyền ' + (action === 'view' ? 'xem' : 'thêm') + ' dữ liệu Lương.';
    return null;
  }
  const periodOf = p => (p && /^\d{4}-\d{2}$/.test(p)) ? p : APP().period();
  function limitRows(rows, limit){
    const n = Math.max(1, Math.min(num(limit) || 40, 100));
    return { total: rows.length, shown: Math.min(n, rows.length), rows: rows.slice(0, n) };
  }
  function tripBrief(t){
    return { ngay: t.date, ma: t.tripCode, laiXe: t.driverCode, bienSo: t.plate, khach: t.project, tuyen: t.route || '',
      di: t.origin || '', den: t.destination || '', km: t.km == null ? null : t.km, loai: t.tripType || (t.isSurge ? 'surge' : 'normal'), trangThai: t.status };
  }
  const P_PERIOD = { type: 'string', description: 'Kỳ lương dạng YYYY-MM. Bỏ trống = kỳ đang xem trên màn hình.' };

  const TOOLS = [
    {
      name: 'doc_huong_dan',
      description: 'Đọc trang "Hướng dẫn sử dụng" của phần mềm: quy trình mỗi kỳ lương, các quy tắc tính lương/phụ cấp đang áp dụng, cách cấu hình và nhập liệu. GỌI trước khi trả lời mọi câu hỏi về cách dùng hoặc cách tính.',
      input_schema: { type: 'object', properties: {} },
      needs: 'app', maxChars: 40000,   // trang hướng dẫn dài ~10.000 ký tự và sẽ còn dài thêm
      run(){
        const html = APP().guideHtml();
        const doc = new DOMParser().parseFromString('<div>' + html + '</div>', 'text/html');
        doc.querySelectorAll('tr').forEach(tr => { tr.appendChild(doc.createTextNode('\n')); });
        doc.querySelectorAll('li,p,h1,h3,summary,div.hint').forEach(el => { el.appendChild(doc.createTextNode('\n')); });
        const text = (doc.body.textContent || '').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
        return { huongDan: text };
      },
    },
    {
      name: 'xem_ky_luong',
      description: 'Tổng quan 1 kỳ lương: đã chốt chưa, số lái xe, số chuyến, tổng thực nhận, số cảnh báo dữ liệu.',
      input_schema: { type: 'object', properties: { ky: P_PERIOD } },
      needs: 'app', perm: 'view',
      run({ ky }){
        const a = APP(), p = periodOf(ky), rows = a.payrollRows(p);
        const sum = k => rows.reduce((s, r) => s + num(r[k]), 0);
        return { ky: p, daChot: !!a.isPeriodLocked(p), soLaiXe: rows.length, soChuyen: rows.reduce((s, r) => s + (r.trips || []).length, 0),
          tongLuongCoDinh: Math.round(sum('coDinh')), tongLuongChuyen: Math.round(sum('chuyen') + sum('tangCuong')), tongPhuCap: Math.round(sum('phuCap')),
          tongThuongPhatNhienLieu: Math.round(sum('thuong')), tongKhauTru: Math.round(sum('khauTru')), tongThucNhan: Math.round(sum('thucNhan')),
          soLaiXeCoCanhBao: rows.filter(r => (r.warnings || []).length).length };
      },
    },
    {
      name: 'bang_luong',
      description: 'Bảng lương của kỳ: mỗi lái xe 1 dòng (lương cố định, lương chuyến, phụ cấp, thưởng/phạt nhiên liệu, khấu trừ, thực nhận, số chuyến, cảnh báo). Có thể lọc theo mã/tên lái xe.',
      input_schema: { type: 'object', properties: { ky: P_PERIOD, tim: { type: 'string', description: 'Lọc theo mã hoặc tên lái xe (không phân biệt dấu).' }, gioi_han: { type: 'integer', description: 'Số dòng tối đa, mặc định 40.' } } },
      needs: 'app', perm: 'view',
      run({ ky, tim, gioi_han }){
        const a = APP(), p = periodOf(ky);
        let rows = a.payrollRows(p);
        if(tim){ const q = norm(tim); rows = rows.filter(r => norm((r.driver || {}).code + ' ' + (r.driver || {}).name).includes(q)); }
        const lim = limitRows(rows, gioi_han);
        return { ky: p, daChot: !!a.isPeriodLocked(p), tong: lim.total, dangHien: lim.shown, laiXe: lim.rows.map(r => ({
          ma: r.driver.code, ten: r.driver.name, luongCoDinh: Math.round(num(r.coDinh)), luongChuyen: Math.round(num(r.chuyen)), tangCuong: Math.round(num(r.tangCuong)),
          phuCap: Math.round(num(r.phuCap)), thuongPhatNhienLieu: Math.round(num(r.thuong)), khauTru: Math.round(num(r.khauTru)), thucNhan: Math.round(num(r.thucNhan)),
          soChuyen: (r.trips || []).length, canhBao: r.warnings || [] })) };
      },
    },
    {
      name: 'chi_tiet_luong_lai_xe',
      description: 'Chi tiết lương 1 lái xe trong 1 kỳ: các khoản phụ cấp, khoản khấu trừ, cảnh báo, biển số đã chạy, khách hàng đã chạy. Dùng khi cần giải thích vì sao lương ra con số đó.',
      input_schema: { type: 'object', properties: { ma_lai_xe: { type: 'string', description: 'Mã lái xe, VD LX001 (tra bằng tra_cuu_danh_muc nếu chưa biết).' }, ky: P_PERIOD }, required: ['ma_lai_xe'] },
      needs: 'app', perm: 'view',
      run({ ma_lai_xe, ky }){
        const a = APP(), p = periodOf(ky);
        const r = a.payrollRows(p).find(x => x.driver && String(x.driver.code).toLowerCase() === String(ma_lai_xe).toLowerCase());
        if(!r) return { loi: 'Không thấy lái xe ' + ma_lai_xe + ' trong bảng lương kỳ ' + p + ' (có thể đã nghỉ việc và không phát sinh gì trong kỳ).' };
        return { ky: p, daChot: !!a.isPeriodLocked(p), ma: r.driver.code, ten: r.driver.name, luongCoDinh: Math.round(num(r.coDinh)), luongChuyen: Math.round(num(r.chuyen)),
          tangCuong: Math.round(num(r.tangCuong)), phuCap: Math.round(num(r.phuCap)), thuongPhatNhienLieu: Math.round(num(r.thuong)), khauTru: Math.round(num(r.khauTru)),
          tongThuNhap: Math.round(num(r.tongThuNhap)), thucNhan: Math.round(num(r.thucNhan)), soChuyen: (r.trips || []).length, soChuyenTangCuong: r.surgeCount || 0,
          khachDaChay: r.projects || [], bienSoDaChay: r.plates || [],
          cacKhoanPhuCap: (r.phuCapLines || []).map(l => ({ ten: l.name, soLuong: l.qty, donGia: l.rate, thanhTien: Math.round(num(l.amount)) })),
          cacKhoanKhauTru: (r.deductionLines || []).map(d => ({ ngay: d.date, loai: d.type, soTien: num(d.amount), lyDo: d.reason || '' })), canhBao: r.warnings || [] };
      },
    },
    {
      name: 'tim_chuyen',
      description: 'Tìm các chuyến trong Lịch lái xe. Lọc theo kỳ (hoặc khoảng ngày), lái xe, khách hàng, biển số. Trả tối đa 100 dòng.',
      input_schema: { type: 'object', properties: { ky: P_PERIOD, tu_ngay: { type: 'string', description: 'YYYY-MM-DD' }, den_ngay: { type: 'string', description: 'YYYY-MM-DD' },
        ma_lai_xe: { type: 'string' }, khach_hang: { type: 'string', description: 'Mã khách hàng, VD GHN, NTF.' }, bien_so: { type: 'string' }, gioi_han: { type: 'integer' } } },
      needs: 'app', perm: 'view',
      run(i){
        const a = APP(), st = a.state();
        let rows = st.trips.slice();
        if(i.tu_ngay || i.den_ngay){ rows = rows.filter(t => (!i.tu_ngay || t.date >= i.tu_ngay) && (!i.den_ngay || t.date <= i.den_ngay)); }
        else { const p = periodOf(i.ky); rows = rows.filter(t => a.getPeriod(t.date) === p); }
        if(i.ma_lai_xe) rows = rows.filter(t => String(t.driverCode).toLowerCase() === String(i.ma_lai_xe).toLowerCase());
        if(i.khach_hang) rows = rows.filter(t => String(t.project).toLowerCase() === String(i.khach_hang).toLowerCase());
        if(i.bien_so) rows = rows.filter(t => norm(t.plate) === norm(i.bien_so));
        rows.sort((x, y) => String(y.date).localeCompare(String(x.date)));
        const lim = limitRows(rows, i.gioi_han);
        return { tong: lim.total, dangHien: lim.shown, chuyen: lim.rows.map(tripBrief) };
      },
    },
    {
      name: 'tim_khau_tru',
      description: 'Danh sách khoản khấu trừ (tạm ứng, phạt, bồi thường…) theo kỳ và/hoặc lái xe.',
      input_schema: { type: 'object', properties: { ky: P_PERIOD, ma_lai_xe: { type: 'string' } } },
      needs: 'app', perm: 'view',
      run({ ky, ma_lai_xe }){
        const a = APP(), p = periodOf(ky);
        let rows = a.state().deductions.filter(d => a.getPeriod(d.date) === p);
        if(ma_lai_xe) rows = rows.filter(d => String(d.driverCode).toLowerCase() === String(ma_lai_xe).toLowerCase());
        const lim = limitRows(rows, 100);
        return { ky: p, daChot: !!a.isPeriodLocked(p), tong: lim.total, tongSoTien: Math.round(rows.reduce((s, d) => s + num(d.amount), 0)),
          khoan: lim.rows.map(d => ({ ngay: d.date, laiXe: d.driverCode, loai: d.type, soTien: num(d.amount), lyDo: d.reason || '' })) };
      },
    },
    {
      name: 'tra_cuu_danh_muc',
      description: 'Tra danh mục lái xe, xe hoặc khách hàng theo từ khoá (mã, tên, biển số). Dùng để biết đúng mã lái xe/biển số/mã khách hàng trước khi mở form thêm chuyến hoặc khấu trừ.',
      input_schema: { type: 'object', properties: { loai: { type: 'string', enum: ['lai_xe', 'xe', 'khach_hang'] }, tu_khoa: { type: 'string', description: 'Bỏ trống = liệt kê.' } }, required: ['loai'] },
      needs: 'app', perm: 'view',
      run({ loai, tu_khoa }){
        const st = APP().state(), q = norm(tu_khoa || '');
        const hit = (...f) => !q || norm(f.join(' ')).includes(q);
        let rows;
        if(loai === 'lai_xe') rows = st.drivers.filter(d => hit(d.code, d.name, d.plate)).map(d => ({ ma: d.code, ten: d.name, trangThai: d.status, bienSoPhuTrach: d.plate || '' }));
        else if(loai === 'xe') rows = st.vehicles.filter(v => hit(v.plate, v.vehicleType)).map(v => ({ bienSo: v.plate, taiTrongTan: v.capacity, loaiXe: v.vehicleType, trangThai: v.status }));
        else rows = st.customers.filter(c => hit(c.code, c.name)).map(c => ({ ma: c.code, ten: c.name, cachTinh: c.calcMethod }));
        const lim = limitRows(rows, 50);
        return { tong: lim.total, dangHien: lim.shown, ketQua: lim.rows };
      },
    },
    {
      name: 'mo_trang',
      description: 'Mở 1 trang/chức năng của phần mềm theo menu. Danh sách trang hợp lệ (key — tên hiển thị): ' + menuItems().map(i => i.key + ' — ' + i.label).join('; ') + '.',
      input_schema: { type: 'object', properties: { trang: { type: 'string', description: 'key của trang trong danh sách.' } }, required: ['trang'] },
      run({ trang }){
        const it = menuItems().find(x => x.key === trang);
        if(!it) return { loi: 'Không có trang "' + trang + '".' };
        const a = APP();
        if(it.adminOnly && a && !a.isAdmin()) return { loi: 'Trang này chỉ dành cho Admin.' };
        const inVanDon = !a;
        if(it.section){
          if(a) a.setSection(it.section);
          else location.href = ROOT + 'index.html' + (it.section === 'home' ? '' : '?section=' + encodeURIComponent(it.section));
        }else if(it.vd){
          // Mục của app Vận đơn: mở bằng chuyển trang (cùng phiên đăng nhập)
          location.href = ROOT + 'van-don/index.html?' + it.vd;
        }else return { loi: 'Trang không mở được.' };
        const reload = inVanDon || !!it.vd;   // chuyển hẳn sang trang web khác (không phải đổi mục trong app Lương)
        return { ok: true, daMo: it.label, ghiChu: reload ? 'Đang chuyển trang.' : '', chuyenTrang: reload };
      },
    },
    {
      name: 'doi_ky_luong',
      description: 'Đổi "Kỳ lương đang xem" trên màn hình (mọi màn hình của phần Lương theo kỳ này).',
      input_schema: { type: 'object', properties: { ky: { type: 'string', description: 'YYYY-MM' } }, required: ['ky'] },
      needs: 'app',
      run({ ky }){
        if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(ky || '')) return { loi: 'Kỳ phải có dạng YYYY-MM, VD 2026-12.' };
        APP().setPeriod(ky);
        return { ok: true, kyDangXem: ky };
      },
    },
    {
      name: 'mo_form_them_chuyen',
      description: 'Mở form "Thêm chuyến" ở Lịch lái xe với dữ liệu điền sẵn. KHÔNG tự lưu — người dùng kiểm tra rồi tự bấm Lưu. Cần ít nhất lái xe và khách hàng. Mã lái xe/biển số/khách hàng phải lấy từ tra_cuu_danh_muc.',
      input_schema: { type: 'object', properties: {
        ngay: { type: 'string', description: 'YYYY-MM-DD, bỏ trống = ngày mặc định của form.' }, ma_lai_xe: { type: 'string' }, bien_so: { type: 'string', description: 'Bỏ trống = xe đang phụ trách của lái xe.' },
        khach_hang: { type: 'string', description: 'Mã khách hàng.' }, loai_chuyen: { type: 'string', enum: ['normal', 'surge', 'return', 'standby', 'point', 'off'], description: 'normal=Chuyến, surge=Tăng cường, return=Trả hàng, standby=Trực, point=Trả điểm, off=Nghỉ.' },
        tuyen: { type: 'string', description: 'Tuyến đường đúng như trong bảng giá (nếu khách tính theo tuyến).' }, so_km: { type: 'number' }, diem_di: { type: 'string' }, diem_den: { type: 'string' }, so_diem_giao: { type: 'integer' } }, required: ['ma_lai_xe', 'khach_hang'] },
      needs: 'app', perm: 'create', opensForm: true,
      run(i){
        const a = APP(), st = a.state();
        const drv = a.driverByCode(i.ma_lai_xe);
        if(!drv) return { loi: 'Không có lái xe mã "' + i.ma_lai_xe + '". Hãy tra lại bằng tra_cuu_danh_muc.' };
        if(!a.customerByCode(i.khach_hang)) return { loi: 'Không có khách hàng mã "' + i.khach_hang + '" ở phần Lương. Hãy tra lại bằng tra_cuu_danh_muc.' };
        const plate = i.bien_so || drv.plate || '';
        if(plate && !a.vehicleByPlate(plate)) return { loi: 'Không có xe biển số "' + plate + '".' };
        if(i.ngay && !/^\d{4}-\d{2}-\d{2}$/.test(i.ngay)) return { loi: 'Ngày phải dạng YYYY-MM-DD.' };
        if(i.ngay && a.isPeriodLocked(a.getPeriod(i.ngay))) return { loi: 'Kỳ ' + a.periodLabelVi(a.getPeriod(i.ngay)) + ' đã chốt lương — không thêm chuyến vào được.' };
        const pre = { driverCode: drv.code, plate, project: i.khach_hang };
        if(i.ngay) pre.date = i.ngay;
        if(i.loai_chuyen) pre.tripType = i.loai_chuyen;
        if(i.tuyen) pre.route = i.tuyen;
        if(i.so_km != null) pre.km = i.so_km;
        if(i.diem_di) pre.origin = i.diem_di;
        if(i.diem_den) pre.destination = i.diem_den;
        if(i.so_diem_giao != null) pre.pointCount = i.so_diem_giao;
        a.openTripForm(pre);
        return { ok: true, ghiChu: 'Đã mở form Thêm chuyến điền sẵn. CHƯA lưu — người dùng cần kiểm tra và bấm Lưu.' };
      },
    },
    {
      name: 'mo_form_them_khau_tru',
      description: 'Mở form "Thêm khoản khấu trừ" với dữ liệu điền sẵn. KHÔNG tự lưu — người dùng kiểm tra rồi tự bấm Lưu.',
      input_schema: { type: 'object', properties: { ma_lai_xe: { type: 'string' }, so_tien: { type: 'number', description: 'Số tiền (đồng), dương.' },
        loai: { type: 'string', enum: ['Tạm ứng', 'Phạt vi phạm', 'Bồi thường', 'Khác'] }, ly_do: { type: 'string' }, ngay: { type: 'string', description: 'YYYY-MM-DD' } }, required: ['ma_lai_xe', 'so_tien'] },
      needs: 'app', perm: 'create', opensForm: true,
      run(i){
        const a = APP();
        const drv = a.driverByCode(i.ma_lai_xe);
        if(!drv) return { loi: 'Không có lái xe mã "' + i.ma_lai_xe + '". Hãy tra lại bằng tra_cuu_danh_muc.' };
        if(!(num(i.so_tien) > 0)) return { loi: 'Số tiền phải lớn hơn 0.' };
        if(i.ngay && !/^\d{4}-\d{2}-\d{2}$/.test(i.ngay)) return { loi: 'Ngày phải dạng YYYY-MM-DD.' };
        if(i.ngay && a.isPeriodLocked(a.getPeriod(i.ngay))) return { loi: 'Kỳ ' + a.periodLabelVi(a.getPeriod(i.ngay)) + ' đã chốt lương — không thêm khấu trừ vào được.' };
        const pre = { driverCode: drv.code, amount: num(i.so_tien) };
        if(i.ngay) pre.date = i.ngay;
        if(i.loai) pre.type = i.loai;
        if(i.ly_do) pre.reason = i.ly_do;
        a.openDeductionForm(pre);
        return { ok: true, ghiChu: 'Đã mở form Thêm khấu trừ điền sẵn. CHƯA lưu — người dùng cần kiểm tra và bấm Lưu.' };
      },
    },
  ];
  const availableTools = () => TOOLS.filter(t => !(t.needs === 'app' && !APP()));
  const toolDefs = () => availableTools().map(t => ({ name: t.name, description: t.description, input_schema: t.input_schema }));

  async function execTool(block){
    const tool = availableTools().find(t => t.name === block.name);
    let out, isError = false, opened = false, navigated = false;
    try{
      if(!tool) throw new Error('Công cụ không tồn tại.');
      const deny = tool.perm ? needPerm(tool.perm) : null;
      if(deny){ out = { loi: deny }; isError = true; }
      else{
        out = await tool.run(block.input || {});
        if(out && out.loi) isError = true;
        if(tool.opensForm && out && out.ok) opened = true;
        if(out && out.chuyenTrang) navigated = true;
      }
    }catch(e){ out = { loi: 'Lỗi khi chạy công cụ: ' + (e && e.message || e) }; isError = true; }
    let text = JSON.stringify(out);
    const cap = (tool && tool.maxChars) || MAX_TOOL_CHARS;
    if(text.length > cap) text = text.slice(0, cap) + '…[đã cắt bớt vì quá dài — hãy hỏi lọc hẹp hơn]';
    return { result: { type: 'tool_result', tool_use_id: block.id, content: text, ...(isError ? { is_error: true } : {}) }, opened, navigated };
  }

  /* ============================== NGỮ CẢNH ============================== */
  function contextText(){
    const a = APP(), lines = [];
    lines.push('Ứng dụng: ' + (a ? 'phần mềm Lương (có công cụ tra cứu dữ liệu)' : 'phần Vận đơn (chưa có công cụ tra cứu dữ liệu — chỉ hướng dẫn chung và mở trang)'));
    lines.push('Hôm nay: ' + new Date().toISOString().slice(0, 10));
    if(a){
      const p = a.period();
      lines.push('Kỳ lương đang xem: ' + p + (a.isPeriodLocked(p) ? ' (ĐÃ chốt)' : ' (chưa chốt)'));
      const sec = menuItems().find(i => i.section === a.section());
      lines.push('Trang đang mở: ' + (sec ? sec.label : a.section()));
      lines.push('Vai trò: ' + (a.isAdmin() ? 'Admin' : 'người dùng thường'));
    }
    return lines.join('\n');
  }

  /* ============================== GỌI MÁY CHỦ ============================== */
  function plainToken(){
    try{
      const s = JSON.parse(localStorage.getItem(AUTH_KEY) || 'null');
      if(s && s.access_token) return s.access_token;
    }catch(e){}
    return null;
  }
  async function callApi(history){
    const init = { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: history, tools: toolDefs(), context: contextText() }) };
    let res;
    if(APP()) res = await APP().authFetch(ENDPOINT, init);
    else{
      const tk = plainToken();
      if(!tk) throw new Error('Chưa đăng nhập.');
      init.headers.apikey = CFG.supabaseKey; init.headers.Authorization = 'Bearer ' + tk;
      res = await fetch(ENDPOINT, init);
    }
    let data = null;
    try{ data = await res.json(); }catch(e){}
    if(!res.ok){
      if(res.status === 404) throw new Error('Trợ lý chưa được cài đặt ở máy chủ (chưa deploy hàm vt-chat).');
      throw new Error((data && data.error) || ('Lỗi máy chủ (' + res.status + ').'));
    }
    return data;
  }

  /* ============================== TRẠNG THÁI + LƯU TẠM ============================== */
  let history = [];   // messages gửi cho Claude (CHỈ nối thêm, không sửa — khối thinking phải giữ nguyên)
  let view = [];      // các bong bóng hiển thị: {role:'user'|'bot'|'tool'|'err', text}
  let busy = false;
  try{
    const saved = JSON.parse(sessionStorage.getItem(STORE_KEY) || 'null');
    if(saved && Array.isArray(saved.history) && Array.isArray(saved.view)){ history = saved.history; view = saved.view; }
  }catch(e){}
  function persist(){ try{ sessionStorage.setItem(STORE_KEY, JSON.stringify({ history, view })); }catch(e){} }
  // Trang chuyển đi (mở mục Vận đơn) ngay lúc đang chạy công cụ → lịch sử có thể dừng ở yêu cầu công cụ chưa có kết quả
  // (API sẽ báo lỗi). Bổ sung kết quả còn thiếu — chỉ NỐI THÊM, không sửa gì đã có.
  (function repairHistory(){
    const last = history[history.length - 1];
    if(!last || last.role !== 'assistant' || !Array.isArray(last.content)) return;
    const uses = last.content.filter(b => b && b.type === 'tool_use');
    if(!uses.length) return;
    history.push({ role: 'user', content: uses.map(b => ({ type: 'tool_result', tool_use_id: b.id, content: '{"ok":true,"ghiChu":"Đã chuyển sang trang khác."}' })) });
    persist();
  })();

  /* ============================== GIAO DIỆN ============================== */
  const css = `
  #vtcb-fab{position:fixed;right:20px;bottom:20px;z-index:120;width:54px;height:54px;border-radius:50%;border:0;cursor:pointer;
    background:var(--accent-solid,#285491);color:#fff;box-shadow:0 6px 20px -4px rgba(15,23,36,.45);display:flex;align-items:center;justify-content:center;}
  #vtcb-fab:hover{background:var(--accent-solid-hover,#163A6B);}
  #vtcb-fab:focus-visible{outline:3px solid #fff;outline-offset:-6px;}
  #vtcb-fab svg{width:26px;height:26px;}
  #vtcb-dot{position:absolute;top:6px;right:6px;width:11px;height:11px;border-radius:50%;background:#E5484D;border:2px solid #fff;}
  #vtcb-panel{position:fixed;right:20px;bottom:86px;z-index:120;width:392px;max-width:calc(100vw - 24px);height:min(600px,calc(100vh - 110px));
    background:var(--surface,#fff);color:var(--ink,#1E2A3B);border:1px solid var(--border,#E3E8F0);border-radius:14px;
    box-shadow:0 12px 40px -8px rgba(15,23,36,.35);display:flex;flex-direction:column;overflow:hidden;font:14px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;}
  #vtcb-panel[hidden]{display:none;}
  .vtcb-head{display:flex;align-items:center;gap:8px;padding:11px 14px;background:var(--accent-solid,#285491);color:#fff;}
  .vtcb-head b{flex:1;font-size:15px;}
  .vtcb-head button{background:transparent;border:0;color:#fff;cursor:pointer;font-size:12.5px;padding:4px 8px;border-radius:6px;}
  .vtcb-head button:hover{background:rgba(255,255,255,.18);}
  #vtcb-body{flex:1;overflow-y:auto;padding:12px;display:flex;flex-direction:column;gap:8px;background:var(--bg,#F5F7FB);}
  .vtcb-msg{max-width:88%;padding:8px 11px;border-radius:12px;word-wrap:break-word;overflow-wrap:anywhere;}
  .vtcb-msg.user{align-self:flex-end;background:var(--accent-solid,#285491);color:#fff;border-bottom-right-radius:4px;white-space:pre-wrap;}
  .vtcb-msg.bot{align-self:flex-start;background:var(--surface,#fff);border:1px solid var(--border,#E3E8F0);border-bottom-left-radius:4px;}
  .vtcb-msg.bot p{margin:0 0 6px;} .vtcb-msg.bot p:last-child{margin:0;}
  .vtcb-msg.bot ul,.vtcb-msg.bot ol{margin:4px 0 6px;padding-left:20px;}
  .vtcb-msg.bot code{background:var(--surface-2,#EDF1F7);padding:1px 4px;border-radius:4px;font-size:12.5px;}
  .vtcb-msg.tool{align-self:flex-start;font-size:12.5px;color:var(--ink-muted,#55607A);padding:0 4px;}
  .vtcb-msg.err{align-self:stretch;background:var(--danger-soft,#FDECEC);color:var(--danger,#C81A11);border:1px solid var(--danger,#C81A11);font-size:13px;}
  .vtcb-typing{align-self:flex-start;color:var(--ink-muted,#55607A);font-size:13px;padding:0 4px;}
  .vtcb-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:4px;}
  .vtcb-chips button{background:var(--surface,#fff);border:1px solid var(--accent,#285491);color:var(--accent,#285491);border-radius:999px;padding:5px 11px;font-size:13px;cursor:pointer;}
  .vtcb-chips button:hover{background:var(--accent-soft,#EAF1FB);}
  .vtcb-foot{display:flex;gap:8px;padding:10px;border-top:1px solid var(--border,#E3E8F0);background:var(--surface,#fff);}
  #vtcb-input{flex:1;resize:none;border:1px solid var(--border-input,#8A94A6);border-radius:10px;padding:8px 10px;font:inherit;max-height:96px;background:var(--surface,#fff);color:inherit;}
  #vtcb-send{border:0;border-radius:10px;background:var(--accent-solid,#285491);color:#fff;padding:0 14px;cursor:pointer;font-weight:600;}
  #vtcb-send:disabled{opacity:.5;cursor:default;}
  .vtcb-note{font-size:11.5px;color:var(--ink-muted,#55607A);text-align:center;padding:0 10px 8px;background:var(--surface,#fff);}
  @media (max-width:520px){#vtcb-panel{right:8px;bottom:78px;} #vtcb-fab{right:12px;bottom:12px;}}
  `;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  const fab = document.createElement('button');
  fab.id = 'vtcb-fab'; fab.type = 'button'; fab.title = 'Trợ lý VIT TRANS'; fab.setAttribute('aria-label', 'Mở trợ lý VIT TRANS');
  fab.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M8 9h8"/><path d="M8 13h5"/></svg><span id="vtcb-dot" hidden></span>';
  const panel = document.createElement('div');
  panel.id = 'vtcb-panel'; panel.hidden = true; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Trợ lý VIT TRANS');
  panel.innerHTML = `<div class="vtcb-head"><b>Trợ lý VIT TRANS</b><button type="button" id="vtcb-new" title="Xoá cuộc trò chuyện, bắt đầu lại">Cuộc mới</button><button type="button" id="vtcb-close" aria-label="Đóng">✕</button></div>
    <div id="vtcb-body" aria-live="polite"></div>
    <div class="vtcb-foot"><textarea id="vtcb-input" rows="1" placeholder="Hỏi cách dùng, tra lương, mở trang…" maxlength="2000"></textarea><button type="button" id="vtcb-send">Gửi</button></div>
    <div class="vtcb-note">Trợ lý là AI, có thể sai — hãy đối chiếu số liệu quan trọng. Trợ lý không tự lưu dữ liệu.</div>`;
  document.body.appendChild(fab); document.body.appendChild(panel);
  const $ = id => document.getElementById(id);
  const body = $('vtcb-body'), input = $('vtcb-input'), sendBtn = $('vtcb-send');

  // Markdown rút gọn, AN TOÀN (escape trước rồi mới thêm thẻ): đậm, mã, danh sách, xuống dòng.
  function md(text){
    const lines = esc(text).split('\n');
    let html = '', list = null;
    const close = () => { if(list){ html += '</' + list + '>'; list = null; } };
    const inline = s => s.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>');
    for(const raw of lines){
      const ul = /^\s*[-*•]\s+(.*)$/.exec(raw), ol = /^\s*\d+[.)]\s+(.*)$/.exec(raw);
      if(ul){ if(list !== 'ul'){ close(); html += '<ul>'; list = 'ul'; } html += '<li>' + inline(ul[1]) + '</li>'; }
      else if(ol){ if(list !== 'ol'){ close(); html += '<ol>'; list = 'ol'; } html += '<li>' + inline(ol[1]) + '</li>'; }
      else if(!raw.trim()) close();
      else { close(); html += '<p>' + inline(raw.replace(/^#{1,4}\s+/, '')) + '</p>'; }
    }
    close();
    return html;
  }
  function paint(){
    body.innerHTML = '';
    if(!view.length){
      const hello = document.createElement('div');
      hello.className = 'vtcb-msg bot';
      hello.innerHTML = '<p>Chào anh/chị, mình là trợ lý VIT TRANS. Mình giúp được:</p><ul><li>Hướng dẫn dùng phần mềm, giải thích cách tính lương</li><li>Tra bảng lương, chuyến, khấu trừ' + (APP() ? '' : ' (chỉ ở phần Lương)') + '</li><li>Mở trang, mở sẵn form thêm chuyến/khấu trừ</li></ul>';
      body.appendChild(hello);
      const chips = document.createElement('div'); chips.className = 'vtcb-chips';
      const qs = APP() ? ['Mỗi kỳ lương làm những bước nào?', 'Tổng quan kỳ lương đang xem', 'Lương cứng được tính thế nào?'] : ['Mở Đơn hàng', 'Mở Bảng lương'];
      qs.forEach(q => { const b = document.createElement('button'); b.type = 'button'; b.textContent = q; b.onclick = () => send(q); chips.appendChild(b); });
      body.appendChild(chips);
    }
    view.forEach(m => {
      const d = document.createElement('div'); d.className = 'vtcb-msg ' + m.role;
      if(m.role === 'bot') d.innerHTML = md(m.text); else d.textContent = m.text;
      body.appendChild(d);
    });
    if(busy){ const t = document.createElement('div'); t.className = 'vtcb-typing'; t.id = 'vtcb-typing'; t.textContent = 'Đang trả lời…'; body.appendChild(t); }
    body.scrollTop = body.scrollHeight;
  }
  function addView(role, text){ view.push({ role, text }); persist(); paint(); }
  const TOOL_LABEL = { doc_huong_dan: 'Đang đọc hướng dẫn…', xem_ky_luong: 'Đang xem tổng quan kỳ lương…', bang_luong: 'Đang tra bảng lương…', chi_tiet_luong_lai_xe: 'Đang tra chi tiết lương…',
    tim_chuyen: 'Đang tìm chuyến…', tim_khau_tru: 'Đang tìm khấu trừ…', tra_cuu_danh_muc: 'Đang tra danh mục…', mo_trang: 'Đang mở trang…', doi_ky_luong: 'Đang đổi kỳ lương…',
    mo_form_them_chuyen: 'Đang mở form thêm chuyến…', mo_form_them_khau_tru: 'Đang mở form khấu trừ…' };

  function setBusy(b){ busy = b; sendBtn.disabled = b; input.disabled = b; paint(); if(!b) input.focus(); }
  function resetChat(){ history = []; view = []; persist(); paint(); }

  async function send(text){
    text = String(text || '').trim();
    if(!text || busy) return;
    // Cuộc trò chuyện đã quá dài: bắt đầu cuộc mới cho gọn (máy chủ giới hạn số tin nhắn).
    if(history.length >= MAX_HISTORY){ resetChat(); addView('tool', 'Cuộc trò chuyện đã dài nên mình bắt đầu cuộc mới.'); }
    input.value = ''; input.style.height = 'auto';
    addView('user', text);
    history.push({ role: 'user', content: text });
    setBusy(true);
    let formOpened = false;
    try{
      for(let step = 0; step < MAX_STEPS; step++){
        const res = await callApi(history);
        history.push({ role: 'assistant', content: res.content });
        const said = res.content.filter(b => b.type === 'text' && b.text && b.text.trim()).map(b => b.text.trim()).join('\n\n');
        if(said) addView('bot', said);
        if(res.stop_reason === 'tool_use'){
          const results = [];
          let navigated = false;
          for(const b of res.content.filter(x => x.type === 'tool_use')){
            addView('tool', TOOL_LABEL[b.name] || 'Đang xử lý…');
            const r = await execTool(b);
            results.push(r.result);
            if(r.opened) formOpened = true;
            if(r.navigated) navigated = true;
          }
          history.push({ role: 'user', content: results });
          persist();
          if(navigated) break;   // trang sắp tải lại — không gọi Claude thêm
          continue;
        }
        if(res.stop_reason === 'refusal') addView('err', 'Trợ lý không thể trả lời yêu cầu này.');
        else if(res.stop_reason === 'max_tokens') addView('tool', '(Câu trả lời bị cắt do quá dài — hãy hỏi cụ thể hơn.)');
        else if(!said) addView('tool', '(Không có nội dung trả lời.)');
        persist();
        break;
      }
    }catch(e){
      addView('err', (e && e.message) || 'Không gọi được trợ lý.');
    }finally{
      setBusy(false);
      persist();
      // Đã mở form điền sẵn → thu khung chat lại để người dùng thấy form (chấm đỏ báo còn tin mới).
      if(formOpened){ panel.hidden = true; $('vtcb-dot').hidden = false; }
    }
  }

  function toggle(open){
    panel.hidden = open === undefined ? !panel.hidden : !open;
    if(!panel.hidden){ $('vtcb-dot').hidden = true; paint(); input.focus(); }
  }
  fab.onclick = () => toggle();
  $('vtcb-close').onclick = () => toggle(false);
  $('vtcb-new').onclick = () => { if(busy) return; resetChat(); input.focus(); };
  sendBtn.onclick = () => send(input.value);
  input.addEventListener('keydown', e => {
    if(e.key === 'Enter' && !e.shiftKey && !e.isComposing){ e.preventDefault(); send(input.value); }
    if(e.key === 'Escape') toggle(false);
  });
  input.addEventListener('input', () => { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 96) + 'px'; });
  paint();
})();
