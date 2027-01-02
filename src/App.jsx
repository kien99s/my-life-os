import { useEffect, useMemo, useState } from 'react';
import { supabase } from './lib/supabase';

const STORAGE_KEYS = {
  profile: 'lifeos_profile_v1',
  milestones: 'lifeos_milestones_v1',
  tasks: 'lifeos_tasks_v1',
  expenses: 'lifeos_expenses_v1',
  dark: 'lifeos_dark_v1',
};

const DEFAULT_PROFILE = {
  name: 'Kiên',
  birthDate: '1999-06-03',
  monthlyBudget: 80000,
  currency: '¥',
};

const DEFAULT_MILESTONES = [
  { id: 'm1', title: 'Ở Nhật', emoji: '🇯🇵', startDate: '2024-04-01' },
  { id: 'm2', title: 'Ngày yêu', emoji: '💖', startDate: '2025-02-14' },
];

const toYMD = (date = new Date()) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const calcAgeAndBirthday = (birthDateStr) => {
  const today = new Date();
  const birth = new Date(`${birthDateStr}T00:00:00`);
  if (Number.isNaN(birth.getTime())) {
    return { years: 0, months: 0, days: 0, daysToBirthday: 0 };
  }

  let years = today.getFullYear() - birth.getFullYear();
  let months = today.getMonth() - birth.getMonth();
  let days = today.getDate() - birth.getDate();

  if (days < 0) {
    const prevMonthLastDay = new Date(today.getFullYear(), today.getMonth(), 0).getDate();
    days += prevMonthLastDay;
    months -= 1;
  }
  if (months < 0) {
    months += 12;
    years -= 1;
  }

  const nextBday = new Date(today.getFullYear(), birth.getMonth(), birth.getDate());
  const todayMid = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (nextBday < todayMid) nextBday.setFullYear(today.getFullYear() + 1);
  const daysToBirthday = Math.round((nextBday - todayMid) / 86400000);

  return {
    years: Math.max(0, years),
    months: Math.max(0, months),
    days: Math.max(0, days),
    daysToBirthday,
  };
};

const daysSince = (startStr) => {
  const start = new Date(`${startStr}T00:00:00`);
  if (Number.isNaN(start.getTime())) return 0;
  const now = new Date();
  const midNow = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(0, Math.floor((midNow - start) / 86400000));
};

const getMonthWeeks = (year, monthIndex) => {
  const lastDay = new Date(year, monthIndex + 1, 0).getDate();
  const weeks = [];
  let start = 1;
  let index = 1;

  while (start <= lastDay) {
    const end = Math.min(lastDay, start + 6);
    weeks.push({
      id: index,
      label: `Tuần ${index}`,
      range: `${start}/${monthIndex + 1} - ${end}/${monthIndex + 1}`,
      startDay: start,
      endDay: end,
    });
    start = end + 1;
    index += 1;
  }
  return weeks;
};

const readLocal = (key, fallback) => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
};

const isTaskDone = (task) => Boolean(task?.done) || task?.status === 'done';

export default function App() {
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [notice, setNotice] = useState('');

  const [dark, setDark] = useState(() => readLocal(STORAGE_KEYS.dark, false));
  const [tab, setTab] = useState('overview');

  const [profile, setProfile] = useState(() => readLocal(STORAGE_KEYS.profile, DEFAULT_PROFILE));
  const [editingProfile, setEditingProfile] = useState(false);

  const [milestones, setMilestones] = useState(() => readLocal(STORAGE_KEYS.milestones, DEFAULT_MILESTONES));
  const [milestoneModal, setMilestoneModal] = useState(null);

  const [tasks, setTasks] = useState(() => readLocal(STORAGE_KEYS.tasks, []));
  const [taskFilter, setTaskFilter] = useState('all');
  const [taskForm, setTaskForm] = useState({
    title: '',
    startDate: toYMD(),
    dueDate: toYMD(),
    priority: 'Cao',
    note: '',
  });

  const [expenses, setExpenses] = useState(() => readLocal(STORAGE_KEYS.expenses, []));
  const [selectedWeek, setSelectedWeek] = useState(null);
  const [expenseForm, setExpenseForm] = useState({
    title: '',
    amount: '',
    category: 'Ăn uống',
    date: toYMD(),
  });

  const pushNotice = (msg) => {
    setNotice(msg);
    window.clearTimeout(pushNotice._t);
    pushNotice._t = window.setTimeout(() => setNotice(''), 2600);
  };

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session ?? null);
      setAuthLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession ?? null);
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.dark, JSON.stringify(dark));
    document.documentElement.classList.toggle('dark', dark);
  }, [dark]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.profile, JSON.stringify(profile));
  }, [profile]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.milestones, JSON.stringify(milestones));
  }, [milestones]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.tasks, JSON.stringify(tasks));
  }, [tasks]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.expenses, JSON.stringify(expenses));
  }, [expenses]);

  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId) return;

    (async () => {
      const [tRes, eRes, mRes, pRes] = await Promise.all([
        supabase.from('tasks').select('*').eq('created_by', userId).order('created_at', { ascending: false }),
        supabase.from('expenses').select('*').eq('created_by', userId).order('spent_at', { ascending: false }),
        supabase.from('milestones').select('*').eq('created_by', userId),
        supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),
      ]);

      if (!tRes.error && tRes.data?.length) setTasks(tRes.data);
      if (!eRes.error && eRes.data?.length) setExpenses(eRes.data);
      if (!mRes.error && mRes.data?.length) {
        setMilestones(
          mRes.data.map((m) => ({
            id: m.id,
            title: m.title,
            emoji: m.emoji || '✨',
            startDate: m.start_date || m.startDate || toYMD(),
          }))
        );
      }
      if (!pRes.error && pRes.data) {
        setProfile((prev) => ({
          ...prev,
          name: pRes.data.full_name || prev.name,
          birthDate: pRes.data.birth_date || prev.birthDate,
          monthlyBudget: pRes.data.monthly_budget ?? prev.monthlyBudget,
        }));
      }
    })();
  }, [session?.user?.id]);

  const todayStr = toYMD();
  const monthKey = todayStr.slice(0, 7);
  const [yearNum, monthNum] = monthKey.split('-').map(Number);

  const weeks = useMemo(() => getMonthWeeks(yearNum, monthNum - 1), [yearNum, monthNum]);
  const ageInfo = useMemo(() => calcAgeAndBirthday(profile.birthDate), [profile.birthDate]);

  const monthExpenses = useMemo(() => {
    return expenses.filter((e) => (e.spent_at || e.date || '').startsWith(monthKey));
  }, [expenses, monthKey]);

  const weekTotals = useMemo(() => {
    return weeks.map((w) => {
      const sum = monthExpenses
        .filter((e) => {
          const d = Number((e.spent_at || e.date || '').slice(8, 10));
          return d >= w.startDay && d <= w.endDay;
        })
        .reduce((acc, item) => acc + Number(item.amount || 0), 0);
      return { ...w, total: sum };
    });
  }, [weeks, monthExpenses]);

  const filteredExpenses = useMemo(() => {
    if (!selectedWeek) return monthExpenses;
    const w = weeks.find((item) => item.id === selectedWeek);
    if (!w) return monthExpenses;
    return monthExpenses.filter((e) => {
      const d = Number((e.spent_at || e.date || '').slice(8, 10));
      return d >= w.startDay && d <= w.endDay;
    });
  }, [selectedWeek, weeks, monthExpenses]);

  const totalMonthSpend = useMemo(
    () => monthExpenses.reduce((acc, item) => acc + Number(item.amount || 0), 0),
    [monthExpenses]
  );

  const groupedTasks = useMemo(() => {
    const active = tasks.filter((t) => !isTaskDone(t));
    const attention = active.filter(
      (t) => (t.due_date && t.due_date <= todayStr) || t.priority === 'Cao'
    );
    const today = active.filter(
      (t) => (t.start_date || todayStr) <= todayStr && (!t.due_date || t.due_date >= todayStr)
    );
    const upcoming = active.filter((t) => (t.start_date || todayStr) > todayStr);
    return { attention, today, upcoming };
  }, [tasks, todayStr]);

  const categoryStats = useMemo(() => {
    const map = {};
    for (const item of monthExpenses) {
      const cat = item.category || 'Khác';
      map[cat] = (map[cat] || 0) + Number(item.amount || 0);
    }
    return Object.entries(map).sort((a, b) => b[1] - a[1]);
  }, [monthExpenses]);

  const handleSignIn = async (e) => {
    e.preventDefault();
    setAuthError('');
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) setAuthError(error.message);
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
  };

  const saveProfile = async () => {
    setEditingProfile(false);
    pushNotice('Đã lưu thông tin hồ sơ');
    if (session?.user?.id) {
      const { error } = await supabase.from('profiles').upsert({
        id: session.user.id,
        full_name: profile.name,
        birth_date: profile.birthDate,
        monthly_budget: Number(profile.monthlyBudget) || 0,
      });
      if (error) pushNotice(`Lỗi đồng bộ hồ sơ: ${error.message}`);
    }
  };

  const addTask = async (e) => {
    e.preventDefault();
    if (!taskForm.title.trim()) return;
    const payload = {
      id: crypto.randomUUID(),
      created_by: session?.user?.id,
      title: taskForm.title.trim(),
      start_date: taskForm.startDate || todayStr,
      due_date: taskForm.dueDate || taskForm.startDate || todayStr,
      priority: taskForm.priority,
      notes: taskForm.note.trim(),
      status: 'open',
      done: false,
      created_at: new Date().toISOString(),
    };
    setTasks((prev) => [payload, ...prev]);
    setTaskForm({ title: '', startDate: todayStr, dueDate: todayStr, priority: 'Cao', note: '' });
    pushNotice('Đã thêm công việc');

    if (session?.user?.id) {
      const { error } = await supabase.from('tasks').insert(payload);
      if (error) pushNotice(`Lỗi lưu Supabase: ${error.message}`);
    }
  };

  const toggleTask = async (task) => {
    const nextDone = !isTaskDone(task);
    const nextStatus = nextDone ? 'done' : 'open';
    setTasks((prev) =>
      prev.map((t) => (t.id === task.id ? { ...t, done: nextDone, status: nextStatus } : t))
    );
    if (session?.user?.id) {
      const { error } = await supabase
        .from('tasks')
        .update({ done: nextDone, status: nextStatus })
        .eq('id', task.id);
      if (error) pushNotice(`Lỗi cập nhật: ${error.message}`);
    }
  };

  const addExpense = async (e) => {
    e.preventDefault();
    const amount = Number(expenseForm.amount);
    if (!expenseForm.title.trim() || !amount) return;
    const payload = {
      id: crypto.randomUUID(),
      created_by: session?.user?.id,
      title: expenseForm.title.trim(),
      amount,
      category: expenseForm.category,
      spent_at: expenseForm.date || todayStr,
    };
    setExpenses((prev) => [payload, ...prev]);
    setExpenseForm({ title: '', amount: '', category: 'Ăn uống', date: todayStr });
    pushNotice('Đã ghi chi tiêu');

    if (session?.user?.id) {
      const { error } = await supabase.from('expenses').insert(payload);
      if (error) pushNotice(`Lỗi lưu chi tiêu: ${error.message}`);
    }
  };

  const saveMilestone = async (e) => {
    e.preventDefault();
    if (!milestoneModal?.title?.trim()) return;
    const item = {
      id: milestoneModal.id || crypto.randomUUID(),
      title: milestoneModal.title.trim(),
      emoji: milestoneModal.emoji || '✨',
      startDate: milestoneModal.startDate || todayStr,
    };
    setMilestones((prev) => {
      const exists = prev.some((m) => m.id === item.id);
      return exists ? prev.map((m) => (m.id === item.id ? item : m)) : [...prev, item];
    });
    setMilestoneModal(null);
    pushNotice('Đã lưu mốc đếm ngày');

    if (session?.user?.id) {
      const { error } = await supabase.from('milestones').upsert({
        id: item.id,
        created_by: session.user.id,
        title: item.title,
        emoji: item.emoji,
        start_date: item.startDate,
      });
      if (error) pushNotice(`Lỗi lưu mốc: ${error.message}`);
    }
  };

  const deleteMilestone = async (id) => {
    setMilestones((prev) => prev.filter((m) => m.id !== id));
    setMilestoneModal(null);
    if (session?.user?.id) {
      await supabase.from('milestones').delete().eq('id', id);
    }
  };

  if (authLoading) {
    return <div className="min-h-screen flex items-center justify-center bg-white text-slate-600">Đang tải...</div>;
  }

  if (!session) {
    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-slate-50 p-4">
        <form onSubmit={handleSignIn} className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
          <h1 className="text-xl font-bold text-slate-900">Đăng nhập</h1>
          <input
            type="email"
            required
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="password"
            required
            placeholder="Mật khẩu"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
          {authError && <p className="text-xs text-rose-600">{authError}</p>}
          <button type="submit" className="w-full rounded-xl bg-slate-900 py-2.5 text-sm font-medium text-white">
            Vào workspace
          </button>
        </form>
      </div>
    );
  }

  const budgetPct = Math.min(100, Math.round((totalMonthSpend / Math.max(1, profile.monthlyBudget)) * 100));

  const visibleTasks =
    taskFilter === 'attention'
      ? groupedTasks.attention
      : taskFilter === 'today'
      ? groupedTasks.today
      : taskFilter === 'upcoming'
      ? groupedTasks.upcoming
      : tasks.filter((t) => !isTaskDone(t));

  return (
    <div className={`min-h-screen w-full pb-24 transition-colors ${dark ? 'bg-slate-950 text-slate-100' : 'bg-white text-slate-900'}`}>
      <header className={`sticky top-0 z-20 flex items-center justify-between border-b px-4 py-3 backdrop-blur ${dark ? 'border-slate-800 bg-slate-950/90' : 'border-slate-100 bg-white/90'}`}>
        <div className="flex items-center gap-2">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">
            {(profile.name || 'K').slice(0, 1).toUpperCase()}
          </span>
          <span className="text-sm font-semibold">{profile.name}</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setDark((d) => !d)}
            className={`rounded-full border px-3 py-1 text-xs ${dark ? 'border-slate-700 text-slate-200' : 'border-slate-200 text-slate-700'}`}
          >
            {dark ? 'Light' : 'Dark'}
          </button>
          <button
            onClick={handleSignOut}
            className="rounded-full border border-rose-200 px-3 py-1 text-xs text-rose-600"
          >
            Đăng xuất
          </button>
        </div>
      </header>

      {notice && (
        <div className="mx-4 mt-3 rounded-xl bg-slate-900 px-3 py-2 text-xs text-white">
          {notice}
        </div>
      )}

      <main className="w-full px-4 py-4 space-y-5">
        {tab === 'overview' && (
          <>
            <section className={`rounded-2xl border p-4 ${dark ? 'border-slate-800 bg-slate-900' : 'border-slate-200/80 bg-gradient-to-r from-indigo-50/70 via-white to-pink-50/70'}`}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h1 className="text-lg font-bold">Xin chào, {profile.name} 👋</h1>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {ageInfo.years} tuổi {ageInfo.months} tháng {ageInfo.days} ngày · Sinh nhật còn {ageInfo.daysToBirthday} ngày
                  </p>
                </div>
                <button
                  onClick={() => (editingProfile ? saveProfile() : setEditingProfile(true))}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700"
                >
                  {editingProfile ? 'Lưu' : 'Sửa'}
                </button>
              </div>
              {editingProfile && (
                <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    value={profile.name}
                    onChange={(e) => setProfile((p) => ({ ...p, name: e.target.value }))}
                    placeholder="Tên hiển thị"
                    className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900"
                  />
                  <input
                    type="date"
                    value={profile.birthDate}
                    onChange={(e) => setProfile((p) => ({ ...p, birthDate: e.target.value }))}
                    className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900"
                  />
                  <input
                    type="number"
                    value={profile.monthlyBudget}
                    onChange={(e) => setProfile((p) => ({ ...p, monthlyBudget: Number(e.target.value) || 0 }))}
                    placeholder="Ngân sách tháng"
                    className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900"
                  />
                </div>
              )}
            </section>

            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold">Đếm ngày</h2>
                <button
                  onClick={() => setMilestoneModal({ title: '', emoji: '✨', startDate: todayStr })}
                  className="rounded-full bg-slate-900 px-3 py-1 text-xs font-medium text-white"
                >
                  + Thêm mốc
                </button>
              </div>
              <div className="flex gap-3 overflow-x-auto pb-1">
                {milestones.map((m) => (
                  <button
                    key={m.id}
                    onClick={() => setMilestoneModal(m)}
                    className={`flex h-24 w-24 shrink-0 flex-col items-center justify-center rounded-full border text-center transition ${
                      dark ? 'border-slate-700 bg-slate-900' : 'border-indigo-100 bg-indigo-50/70'
                    }`}
                  >
                    <span className="text-base leading-none">{m.emoji}</span>
                    <span className="mt-1 text-sm font-bold">{daysSince(m.startDate)}d</span>
                    <span className="max-w-[82px] truncate text-[10px] text-slate-500">{m.title}</span>
                  </button>
                ))}
              </div>
            </section>

            <section className={`rounded-2xl border p-4 space-y-3 ${dark ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-white'}`}>
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold">Chi tiêu theo tuần</h2>
                  <p className="text-xs text-slate-500">
                    Tháng này: {profile.currency}{totalMonthSpend.toLocaleString()} / {profile.currency}{Number(profile.monthlyBudget).toLocaleString()} ({budgetPct}%)
                  </p>
                </div>
                {selectedWeek && (
                  <button onClick={() => setSelectedWeek(null)} className="text-xs text-indigo-600">
                    Bỏ lọc
                  </button>
                )}
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                <div className="h-full rounded-full bg-indigo-600" style={{ width: `${budgetPct}%` }} />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {weekTotals.map((w) => {
                  const active = selectedWeek === w.id;
                  return (
                    <button
                      key={w.id}
                      onClick={() => setSelectedWeek(active ? null : w.id)}
                      className={`rounded-xl border p-2.5 text-left ${
                        active
                          ? 'border-indigo-600 bg-indigo-50 text-indigo-900'
                          : dark
                          ? 'border-slate-800 bg-slate-950'
                          : 'border-slate-200 bg-slate-50/70'
                      }`}
                    >
                      <div className="text-xs font-semibold">{w.label}</div>
                      <div className="text-[10px] text-slate-500">{w.range}</div>
                      <div className="mt-1 text-sm font-bold">
                        {profile.currency}{w.total.toLocaleString()}
                      </div>
                    </button>
                  );
                })}
              </div>
              {selectedWeek && (
                <div className="divide-y divide-slate-100 pt-1">
                  {filteredExpenses.length === 0 ? (
                    <p className="py-2 text-xs text-slate-500">Không có khoản chi nào trong tuần này.</p>
                  ) : (
                    filteredExpenses.map((e) => (
                      <div key={e.id} className="flex items-center justify-between py-2 text-xs">
                        <div>
                          <span className="font-medium">{e.title}</span>
                          <span className="ml-2 text-slate-500">{e.category} · {e.spent_at || e.date}</span>
                        </div>
                        <span className="font-semibold">-{profile.currency}{Number(e.amount).toLocaleString()}</span>
                      </div>
                    ))
                  )}
                </div>
              )}
            </section>

            <section className={`rounded-2xl border p-4 space-y-3 ${dark ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-white'}`}>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { key: 'attention', label: 'Chú ý hạn', count: groupedTasks.attention.length, tone: 'text-rose-600 bg-rose-50 border-rose-200' },
                  { key: 'today', label: 'Hôm nay', count: groupedTasks.today.length, tone: 'text-indigo-600 bg-indigo-50 border-indigo-200' },
                  { key: 'upcoming', label: 'Dự kiến', count: groupedTasks.upcoming.length, tone: 'text-amber-700 bg-amber-50 border-amber-200' },
                ].map((box) => (
                  <button
                    key={box.key}
                    onClick={() => setTaskFilter((prev) => (prev === box.key ? 'all' : box.key))}
                    className={`rounded-xl border p-2.5 text-left ${box.tone}`}
                  >
                    <div className="text-[11px] font-medium">{box.label}</div>
                    <div className="text-lg font-bold">{box.count}</div>
                  </button>
                ))}
              </div>

              <div className="divide-y divide-slate-100">
                {visibleTasks.length === 0 ? (
                  <p className="py-4 text-center text-xs text-slate-500">Không có công việc trong nhóm này.</p>
                ) : (
                  visibleTasks.map((t) => (
                    <div key={t.id} className="flex items-start justify-between gap-3 py-2.5">
                      <label className="flex items-start gap-2.5 text-sm">
                        <input
                          type="checkbox"
                          checked={isTaskDone(t)}
                          onChange={() => toggleTask(t)}
                          className="mt-1 h-4 w-4 rounded border-slate-300"
                        />
                        <div>
                          <div className="font-medium">{t.title}</div>
                          <div className="text-[11px] text-slate-500">
                            Bắt đầu: {t.start_date} · Hạn: {t.due_date}
                          </div>
                          {t.notes && <div className="text-[11px] text-slate-400">{t.notes}</div>}
                        </div>
                      </label>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] text-slate-700">
                        {t.priority}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </section>
          </>
        )}

        {tab === 'stats' && (
          <section className={`rounded-2xl border p-4 space-y-4 ${dark ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-white'}`}>
            <h2 className="text-base font-bold">Thống kê tháng</h2>
            <div className="space-y-2">
              {weekTotals.map((w) => {
                const maxVal = Math.max(1, ...weekTotals.map((x) => x.total));
                return (
                  <div key={w.id} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span>{w.label} ({w.range})</span>
                      <span className="font-semibold">{profile.currency}{w.total.toLocaleString()}</span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
                      <div className="h-full bg-indigo-600" style={{ width: `${Math.round((w.total / maxVal) * 100)}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="pt-2 border-t border-slate-100 space-y-2">
              <h3 className="text-sm font-semibold">Theo danh mục</h3>
              {categoryStats.length === 0 ? (
                <p className="text-xs text-slate-500">Chưa có dữ liệu chi tiêu tháng này.</p>
              ) : (
                categoryStats.map(([cat, val]) => (
                  <div key={cat} className="flex justify-between text-xs">
                    <span>{cat}</span>
                    <span className="font-semibold">{profile.currency}{val.toLocaleString()}</span>
                  </div>
                ))
              )}
            </div>
          </section>
        )}

        {tab === 'tasks' && (
          <section className="space-y-4">
            <form onSubmit={addTask} className={`rounded-2xl border p-4 space-y-2.5 ${dark ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-white'}`}>
              <h2 className="text-sm font-semibold">Thêm việc cần làm</h2>
              <input
                value={taskForm.title}
                onChange={(e) => setTaskForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="Tên công việc"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              />
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="date"
                  value={taskForm.startDate}
                  onChange={(e) => setTaskForm((f) => ({ ...f, startDate: e.target.value }))}
                  className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
                />
                <input
                  type="date"
                  value={taskForm.dueDate}
                  onChange={(e) => setTaskForm((f) => ({ ...f, dueDate: e.target.value }))}
                  className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
                />
                <select
                  value={taskForm.priority}
                  onChange={(e) => setTaskForm((f) => ({ ...f, priority: e.target.value }))}
                  className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
                >
                  <option>Cao</option>
                  <option>Trung bình</option>
                  <option>Thấp</option>
                </select>
              </div>
              <input
                value={taskForm.note}
                onChange={(e) => setTaskForm((f) => ({ ...f, note: e.target.value }))}
                placeholder="Ghi chú ngắn (tùy chọn)"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
              />
              <button type="submit" className="w-full rounded-xl bg-indigo-600 py-2 text-sm font-medium text-white">
                Lưu công việc
              </button>
            </form>

            <div className={`rounded-2xl border p-4 divide-y divide-slate-100 ${dark ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-white'}`}>
              {tasks.length === 0 ? (
                <p className="text-xs text-slate-500">Chưa có công việc nào.</p>
              ) : (
                tasks.map((t) => (
                  <label key={t.id} className="flex items-center justify-between py-2.5 text-sm">
                    <span className={`flex items-center gap-2 ${isTaskDone(t) ? 'line-through text-slate-400' : ''}`}>
                      <input type="checkbox" checked={isTaskDone(t)} onChange={() => toggleTask(t)} />
                      {t.title}
                    </span>
                    <span className="text-xs text-slate-500">{t.due_date}</span>
                  </label>
                ))
              )}
            </div>
          </section>
        )}

        
{tab === 'finance' && (
  <section className="space-y-4">
    <form
      onSubmit={addExpense}
      className={`rounded-2xl border p-4 space-y-3 ${
        dark ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-white'
      }`}
    >
      <h2 className="text-sm font-semibold">Ghi khoản chi mới</h2>

      <input
        required
        value={expenseForm.title}
        onChange={(e) =>
          setExpenseForm((f) => ({ ...f, title: e.target.value }))
        }
        placeholder="Tên khoản chi"
        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
      />

      <input
        required
        type="number"
        min="1"
        value={expenseForm.amount}
        onChange={(e) =>
          setExpenseForm((f) => ({ ...f, amount: e.target.value }))
        }
        placeholder="Số tiền (¥)"
        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
      />

      <div className="grid grid-cols-2 gap-2">
        <select
          value={expenseForm.category}
          onChange={(e) =>
            setExpenseForm((f) => ({ ...f, category: e.target.value }))
          }
          className="rounded-xl border border-slate-300 bg-white px-2 py-2 text-xs text-slate-900"
        >
          <option>Ăn uống</option>
          <option>Di chuyển</option>
          <option>Mua sắm</option>
          <option>Hóa đơn</option>
          <option>Khác</option>
        </select>

        <input
          type="date"
          value={expenseForm.date}
          onChange={(e) =>
            setExpenseForm((f) => ({ ...f, date: e.target.value }))
          }
          className="rounded-xl border border-slate-300 bg-white px-2 py-2 text-xs text-slate-900"
        />
      </div>

      <button
        type="submit"
        className="w-full rounded-xl bg-indigo-600 py-2.5 text-sm font-medium text-white"
      >
        Lưu khoản chi
      </button>
    </form>

    <div className={`rounded-2xl border p-4 ${
      dark ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-white'
    }`}>
      <h2 className="mb-3 text-sm font-semibold">
        Chi tiêu tháng này
      </h2>

      <div className="mb-3 text-xl font-bold">
        {profile.currency}{totalMonthSpend.toLocaleString()}
      </div>

      {filteredExpenses.length === 0 ? (
        <p className="text-xs text-slate-500">
          Chưa có khoản chi nào trong tháng này.
        </p>
      ) : (
        <div className="divide-y divide-slate-100">
          {filteredExpenses.map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between gap-3 py-3"
            >
              <div>
                <p className="text-sm font-medium">{item.title}</p>
                <p className="text-xs text-slate-500">
                  {item.category} · {item.spent_at || item.date}
                </p>
              </div>
              <span className="shrink-0 text-sm font-semibold">
                -{profile.currency}{Number(item.amount).toLocaleString()}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  </section>
)}

{tab === 'schedule' && (
  <section className={`rounded-2xl border p-4 space-y-3 ${
    dark ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-white'
  }`}>
    <h2 className="text-base font-bold">Lịch trình</h2>
    <p className="text-xs text-slate-500">
      Tháng {monthNum}, {yearNum}
    </p>

    <div className="grid grid-cols-7 gap-1 text-center text-xs">
      {['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'].map((day) => (
        <div key={day} className="py-2 font-semibold text-slate-500">
          {day}
        </div>
      ))}

      {Array.from(
        { length: new Date(yearNum, monthNum, 0).getDate() },
        (_, i) => i + 1
      ).map((day) => (
        <div
          key={day}
          className={`rounded-lg py-2 ${
            day === new Date().getDate()
              ? 'bg-indigo-600 font-bold text-white'
              : dark
              ? 'bg-slate-800'
              : 'bg-slate-50'
          }`}
        >
          {day}
        </div>
      ))}
    </div>

    <div className="border-t border-slate-200 pt-3">
      <h3 className="text-sm font-semibold">Sự kiện</h3>
      <p className="mt-2 text-xs text-slate-500">
        Chưa có dữ liệu sự kiện. Phần lịch hiện mới hiển thị lịch tháng,
        chưa kết nối chức năng lưu sự kiện.
      </p>
    </div>
  </section>
)}

<nav className={`fixed bottom-0 left-0 right-0 z-30 border-t px-2 py-2 ${
  dark
    ? 'border-slate-800 bg-slate-950'
    : 'border-slate-200 bg-white'
}`}>
  <div className="mx-auto grid max-w-2xl grid-cols-5 gap-1">
    {[
      { id: 'overview', label: 'Tổng quan', icon: '⌂' },
      { id: 'tasks', label: 'Công việc', icon: '✓' },
      { id: 'finance', label: 'Chi tiêu', icon: '¥' },
      { id: 'stats', label: 'Thống kê', icon: '▥' },
      { id: 'schedule', label: 'Lịch trình', icon: '▦' },
    ].map((item) => (
      <button
        key={item.id}
        onClick={() => setTab(item.id)}
        className={`flex flex-col items-center gap-1 rounded-xl py-2 text-[10px] ${
          tab === item.id
            ? 'bg-indigo-50 font-semibold text-indigo-600'
            : 'text-slate-500'
        }`}
      >
        <span className="text-lg">{item.icon}</span>
        {item.label}
      </button>
    ))}
  </div>
</nav>

{milestoneModal && (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
    <form
      onSubmit={saveMilestone}
      className="w-full max-w-sm space-y-3 rounded-2xl bg-white p-5 text-slate-900 shadow-xl"
    >
      <h2 className="text-base font-bold">
        {milestoneModal.id ? 'Sửa mốc đếm ngày' : 'Thêm mốc đếm ngày'}
      </h2>

      <input
        value={milestoneModal.emoji || ''}
        onChange={(e) =>
          setMilestoneModal((m) => ({ ...m, emoji: e.target.value }))
        }
        placeholder="Icon, ví dụ 💖"
        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
      />

      <input
        required
        value={milestoneModal.title || ''}
        onChange={(e) =>
          setMilestoneModal((m) => ({ ...m, title: e.target.value }))
        }
        placeholder="Tên mốc"
        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
      />

      <input
        required
        type="date"
        value={milestoneModal.startDate || todayStr}
        onChange={(e) =>
          setMilestoneModal((m) => ({ ...m, startDate: e.target.value }))
        }
        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
      />

      <div className="flex flex-wrap justify-between gap-2 pt-2">
        {milestoneModal.id && (
          <button
            type="button"
            onClick={() => deleteMilestone(milestoneModal.id)}
            className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-600"
          >
            Xóa
          </button>
        )}

        <div className="ml-auto flex gap-2">
          <button
            type="button"
            onClick={() => setMilestoneModal(null)}
            className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
          >
            Hủy
          </button>
          <button
            type="submit"
            className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white"
          >
            Lưu
          </button>
        </div>
      </div>
    </form>
  </div>
)}
</main>
    </div>
  );
}
