/**
 * HIB — Supabase Sync Client (Drop-in Module)
 * يعمل تلقائياً عند إدخال Project URL و Anon Public Key،
 * مع بقاء localStorage كنسخة احتياطية عند انقطاع الإنترنت.
 */
(function () {
  window.HIB_SUPABASE_CONFIG = window.HIB_SUPABASE_CONFIG || {
    url: 'https://mfudfpyqfsynzblkymun.supabase.co',      // ضع هنا: https://YOUR-PROJECT.supabase.co
    anonKey: 'sb_publishable_xTCWrUYr2MEvcwKoWL3usA_1qt_lXRr'   // ضع هنا: Anon Public Key (لا تستخدم service_role أبداً!)
  };

  let _sbClient = null;

  function getClient() {
    if (_sbClient) return _sbClient;
    const cfg = window.HIB_SUPABASE_CONFIG;
    if (!cfg.url || !cfg.anonKey || typeof supabase === 'undefined') return null;
    _sbClient = supabase.createClient(cfg.url, cfg.anonKey);
    return _sbClient;
  }

  // دفع حالة الاتصال وإحداثيات GPS من التطبيق إلى Supabase لحظياً
  async function pushTracking(user, status, lat, lng, accuracy) {
    const sb = getClient();
    if (!sb || !user) return;
    const empId = String(user.code || user.empId || user.id);
    const now = new Date().toISOString();
    try {
      await sb.from('hib_online_tracking').upsert({
        emp_id: empId,
        name: user.name,
        dept: user.dept || 'قسم المرافق',
        role_label: user.roleLabel || user.role || 'مهندس مشرف',
        status: status || 'online',
        lat: Number(lat),
        lng: Number(lng),
        accuracy: accuracy || null,
        last_seen: now
      }, { onConflict: 'emp_id' });

      await sb.from('hib_tracking_log').insert({
        emp_id: empId,
        name: user.name,
        role_label: user.roleLabel || user.role || '',
        event_type: status === 'online' ? 'دخول أونلاين (GPS)' : 'خروج من التطبيق',
        lat: Number(lat),
        lng: Number(lng)
      });
    } catch (e) {
      console.warn('[HIB Supabase] Tracking sync skipped:', e.message);
    }
  }

  // جلب المتصلين أونلاين لخريطة التوأم الرقمي
  async function fetchOnlineUsers() {
    const sb = getClient();
    if (!sb) return null;
    const { data, error } = await sb.from('hib_online_tracking').select('*').eq('status', 'online');
    if (error) return null;
    return data;
  }

  // اشتراك لحظي (Realtime) في تغيّرات مواقع المستخدمين
  function subscribeOnlineTracking(onUpdate) {
    const sb = getClient();
    if (!sb) return null;
    return sb
      .channel('hib-tracking-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'hib_online_tracking' }, payload => {
        if (typeof onUpdate === 'function') onUpdate(payload);
      })
      .subscribe();
  }

  // إرسال إشعار خاص لمستخدم محدد
  async function sendNotification(payload) {
    const sb = getClient();
    if (!sb) return null;
    const { data, error } = await sb.from('hib_notifications').insert(payload).select();
    return error ? null : data;
  }

  // جلب الإشعارات الخاصة بالمستخدم الحالي فقط
  async function fetchMyNotifications(empId, isManager) {
    const sb = getClient();
    if (!sb) return null;
    let q = sb.from('hib_notifications').select('*').order('created_at', { ascending: false }).limit(80);
    if (!isManager) {
      q = q.or(`target_code.eq.${empId},by_code.eq.${empId}`);
    }
    const { data, error } = await q;
    return error ? null : data;
  }

  // رفع تسليم تقرير شهري إلى وحدة المتابعة
  async function submitMonthlyReport(sub) {
    const sb = getClient();
    if (!sb) return null;
    const { data, error } = await sb.from('hib_monthly_submissions').insert(sub).select();
    return error ? null : data;
  }

  window.HIB_SB = {
    getClient,
    pushTracking,
    fetchOnlineUsers,
    subscribeOnlineTracking,
    sendNotification,
    fetchMyNotifications,
    submitMonthlyReport
  };
})();
