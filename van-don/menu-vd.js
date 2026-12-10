/* =============================================================================
   van-don/menu-vd.js — dựng thanh menu trên cùng của phần VẬN ĐƠN từ danh sách
   dùng chung shared/menu.js (VT_MENU). KHÔNG khai báo mục menu ở đây: thêm/đổi/bỏ
   chức năng thì sửa shared/menu.js.

   Phải nạp SAU shared/menu.js và TRƯỚC script.js (script.js gắn sự kiện theo id
   navBtnOrders / navBtnCustomers / navBtnAdmin / tabbtn-* ngay lúc mở trang, nên
   các nút phải có sẵn trong trang trước đó).

   Nếu shared/menu.js không nạp được thì không dựng gì ở đây; script.js (hàm
   ensureNavFallback, chạy đầu initApp) sẽ tự tạo nút ẩn đúng id + dòng báo Ctrl+F5.
   ============================================================================= */
(function(){
  'use strict';
  // Icon riêng của phần Vận đơn (giữ nguyên hình như trước), khoá theo "key" của mục.
  var ICONS = {
    "trips": "<svg viewBox=\"0 0 24 24\" width=\"18\" height=\"18\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\"><path d=\"M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2\"></path><path d=\"M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.62l-3.48-4.35A1 1 0 0 0 17.52 8H14\"></path><circle cx=\"17\" cy=\"18\" r=\"2\"></circle><circle cx=\"7\" cy=\"18\" r=\"2\"></circle></svg>",
    "orders": "<svg viewBox=\"0 0 24 24\" width=\"18\" height=\"18\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\"><path d=\"M9 2h6a1 1 0 0 1 1 1v2H8V3a1 1 0 0 1 1-1z\"></path><rect x=\"4\" y=\"4\" width=\"16\" height=\"18\" rx=\"2\"></rect><line x1=\"8\" y1=\"11\" x2=\"16\" y2=\"11\"></line><line x1=\"8\" y1=\"15\" x2=\"16\" y2=\"15\"></line></svg>",
    "kyluong": "<svg viewBox=\"0 0 24 24\" width=\"18\" height=\"18\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\"><rect x=\"3\" y=\"4\" width=\"18\" height=\"18\" rx=\"2\"></rect><path d=\"M16 2v4\"></path><path d=\"M8 2v4\"></path><path d=\"M3 10h18\"></path></svg>",
    "payroll": "<svg viewBox=\"0 0 24 24\" width=\"18\" height=\"18\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\"><rect x=\"2\" y=\"6\" width=\"20\" height=\"12\" rx=\"2\"></rect><circle cx=\"12\" cy=\"12\" r=\"2.5\"></circle></svg>",
    "allowanceUsage": "<svg viewBox=\"0 0 24 24\" width=\"18\" height=\"18\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\"><rect x=\"8\" y=\"2\" width=\"8\" height=\"4\" rx=\"1\"></rect><path d=\"M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2\"></path><path d=\"m9 14 2 2 4-4\"></path></svg>",
    "fuel": "<svg viewBox=\"0 0 24 24\" width=\"18\" height=\"18\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\"><path d=\"M3 22h12\"></path><path d=\"M14 22V4a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v18\"></path><path d=\"M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 4 0V9.83a2 2 0 0 0-.59-1.42L18 5\"></path></svg>",
    "deductions": "<svg viewBox=\"0 0 24 24\" width=\"18\" height=\"18\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\"><circle cx=\"12\" cy=\"12\" r=\"10\"></circle><path d=\"M8 12h8\"></path></svg>",
    "cfg-drivers": "<svg viewBox=\"0 0 24 24\" width=\"18\" height=\"18\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\"><rect x=\"2\" y=\"5\" width=\"20\" height=\"14\" rx=\"2\"></rect><circle cx=\"8\" cy=\"11\" r=\"2\"></circle><path d=\"M5 16c.6-1.2 1.7-2 3-2s2.4.8 3 2\"></path></svg>",
    "cfg-vehicles": "<svg viewBox=\"0 0 24 24\" width=\"18\" height=\"18\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\"><path d=\"M8 6v6\"></path><path d=\"M15 6v6\"></path><path d=\"M2 12h19.6\"></path><circle cx=\"7\" cy=\"18\" r=\"2\"></circle><circle cx=\"16\" cy=\"18\" r=\"2\"></circle></svg>",
    "cfg-customers": "<svg viewBox=\"0 0 24 24\" width=\"18\" height=\"18\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\"><rect x=\"4\" y=\"2\" width=\"16\" height=\"20\" rx=\"2\"></rect><path d=\"M9 22v-4h6v4\"></path></svg>",
    "cfg-routes": "<svg viewBox=\"0 0 24 24\" width=\"18\" height=\"18\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\"><circle cx=\"6\" cy=\"19\" r=\"3\"></circle><path d=\"M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15\"></path><circle cx=\"18\" cy=\"5\" r=\"3\"></circle></svg>",
    "cfg-allowance": "<svg viewBox=\"0 0 24 24\" width=\"18\" height=\"18\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\"><circle cx=\"8\" cy=\"8\" r=\"6\"></circle><path d=\"M18.09 10.37A6 6 0 1 1 10.34 18\"></path></svg>",
    "cfg-bangcong": "<svg viewBox=\"0 0 24 24\" width=\"18\" height=\"18\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\"><rect x=\"3\" y=\"3\" width=\"18\" height=\"18\" rx=\"2\"></rect><path d=\"M3 9h18\"></path><path d=\"M9 3v18\"></path></svg>",
    "customers": "<svg viewBox=\"0 0 24 24\" width=\"18\" height=\"18\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\"><path d=\"M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2\"></path><circle cx=\"9\" cy=\"7\" r=\"4\"></circle><path d=\"M23 21v-2a4 4 0 0 0-3-3.87\"></path><path d=\"M16 3.13a4 4 0 0 1 0 7.75\"></path></svg>",
    "onboarding": "<svg viewBox=\"0 0 24 24\" width=\"18\" height=\"18\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\"><path d=\"M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z\"></path><polyline points=\"14 2 14 8 20 8\"></polyline><line x1=\"8\" y1=\"13\" x2=\"16\" y2=\"13\"></line><line x1=\"8\" y1=\"17\" x2=\"16\" y2=\"17\"></line><line x1=\"8\" y1=\"9\" x2=\"10\" y2=\"9\"></line></svg>",
    "reconciliation": "<svg viewBox=\"0 0 24 24\" width=\"18\" height=\"18\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\"><path d=\"M9 11l3 3L22 4\"></path><path d=\"M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11\"></path></svg>",
    "documents": "<svg viewBox=\"0 0 24 24\" width=\"18\" height=\"18\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\"><line x1=\"22\" y1=\"2\" x2=\"11\" y2=\"13\"></line><polygon points=\"22 2 15 22 11 13 2 9 22 2\"></polygon></svg>",
    "leads": "<svg viewBox=\"0 0 24 24\" width=\"18\" height=\"18\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\"><circle cx=\"11\" cy=\"11\" r=\"7\"></circle><line x1=\"21\" y1=\"21\" x2=\"16.65\" y2=\"16.65\"></line><line x1=\"11\" y1=\"8\" x2=\"11\" y2=\"14\"></line><line x1=\"8\" y1=\"11\" x2=\"14\" y2=\"11\"></line></svg>",
    "admin": "<svg viewBox=\"0 0 24 24\" width=\"18\" height=\"18\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\"><path d=\"M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z\"></path><polyline points=\"9 12 11 14 15 10\"></polyline></svg>",
    "audit": "<svg viewBox=\"0 0 24 24\" width=\"18\" height=\"18\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\"><path d=\"M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8\"></path><path d=\"M3 3v5h5\"></path><path d=\"M12 7v5l4 2\"></path></svg>",
    "guide": "<svg viewBox=\"0 0 24 24\" width=\"18\" height=\"18\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\"><circle cx=\"12\" cy=\"12\" r=\"10\"></circle><path d=\"M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3\"></path><path d=\"M12 17h.01\"></path></svg>"
  };
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }

  function itemHtml(it){
    var icon = '<span class="nav-item-icon">' + (ICONS[it.key] || '') + '</span>';
    var label = '<span class="nav-item-label">' + esc(it.label) + '</span>';
    if (it.vd === undefined) {
      // Mục của app Lương: mở sang index.html?section=…
      return '<a class="nav-item" href="../index.html?section=' + esc(it.section) + '"' +
        (it.adminOnly ? ' data-perm="admin"' : '') + '>' + icon + label + '</a>';
    }
    // Mục của chính app Vận đơn: nút có id để script.js gắn sự kiện / kiểm quyền
    var attrs = ' class="nav-item' + (it.target ? ' nav-subitem' : '') + (it.active ? ' active' : '') + '" id="' + esc(it.vdId) + '"';
    if (it.title) attrs += ' title="' + esc(it.title) + '"';
    if (it.perm) attrs += ' data-perm="' + esc(it.perm) + '"';
    if (it.target) attrs += ' data-target="' + esc(it.target) + '" role="tab" aria-selected="' + (it.active ? 'true' : 'false') + '"';
    return '<button' + attrs + '>' + icon + label + '</button>';
  }

  function menuHtml(M){
    return M.map(function(g){
      if (!g.items) {
        return '<a class="topnav-tab" data-tab="' + esc(g.id) + '" href="../index.html' +
          (g.section && g.section !== 'home' ? '?section=' + esc(g.section) : '') + '">' + esc(g.label) + '</a>';
      }
      var items = g.items;
      if (!items.length) return '';
      return '<div class="topnav-dd">' +
        '<button type="button" class="topnav-tab" data-tab="' + esc(g.id) + '" data-dd="' + esc(g.id) + '">' + esc(g.label) + '</button>' +
        '<div class="topnav-dd-menu" id="dd-' + esc(g.id) + '" hidden>' + items.map(itemHtml).join('') + '</div></div>';
    }).join('');
  }

  var nav = document.getElementById('navroot');
  if (!nav) return;
  var M = window.VT_MENU;
  if (!Array.isArray(M)) { console.error('[menu] Không nạp được shared/menu.js — script.js sẽ dùng menu dự phòng (ensureNavFallback).'); return; }
  nav.insertAdjacentHTML('afterbegin', menuHtml(M));
})();
