
import { useEffect, useState } from 'react'
import { supabase } from './lib/supabase'
import './App.css'

function App() {
  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(true)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [page, setPage] = useState('home')
  const [language, setLanguage] = useState('vi')
  const [tasks, setTasks] = useState([])
  const [workspaceId, setWorkspaceId] = useState(null)
  const [newTask, setNewTask] = useState('')
  const [newPriority, setNewPriority] = useState('medium')
  const [newDueDate, setNewDueDate] = useState('')
  const [taskFilter, setTaskFilter] = useState('all')

  const [editingTask, setEditingTask] = useState(null)
  const [editTaskName, setEditTaskName] = useState('')
  const [editPriority, setEditPriority] = useState('medium')
  const [editDueDate, setEditDueDate] = useState('')
  const vi = language === 'vi'
const filteredTasks = tasks.filter(task => {
  if (taskFilter === 'todo') return !task.done
  if (taskFilter === 'done') return task.done
  return true
})
const isOverdue = (date) => {
  if (!date) return false

  const today = new Date()
  today.setHours(0, 0, 0, 0)

  const dueDate = new Date(`${date}T00:00:00`)

  return dueDate < today
}
  useEffect(() => {
    supabase.auth.getSession().then(({ data, error }) => {
      if (error) setError(error.message)
      setSession(data?.session ?? null)
      setLoading(false)
    })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session)
      setLoading(false)
    })

    return () => subscription.unsubscribe()
  }, [])
  useEffect(() => {
    if (!session) return

    const loadWorkspace = async () => {
      const { data, error } = await supabase
        .from('workspaces')
        .select('id')
        .eq('owner_id', session.user.id)
        .limit(1)
        .maybeSingle()

      if (error) {
        setError(error.message)
        return
      }

      if (data) {
        setWorkspaceId(data.id)
      } else {
        setError('Không tìm thấy workspace cá nhân.')
      }
    }

    loadWorkspace()
  }, [session])
    useEffect(() => {
    if (!workspaceId) return

    const loadTasks = async () => {
      const { data, error } = await supabase
        .from('tasks')
        .select('*')
        .eq('workspace_id', workspaceId)
        .order('created_at', { ascending: false })

      if (error) {
        setError(error.message)
        return
      }

      setTasks(data.map(task => ({
  id: task.id,
  name: task.title,
  done: task.status === 'done',
  priority: task.priority,
  dueDate: task.due_date,
})))
    }

    loadTasks()
  }, [workspaceId])
  const handleLogin = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)

    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    })

    if (error) {
      setError(error.message)
      setLoading(false)
      return
    }

    setSession(data.session)
    setLoading(false)
  }

  const handleLogout = async () => {
    const { error } = await supabase.auth.signOut()

    if (error) {
      setError(error.message)
    }
  }

    const addTask = async () => {
    if (!newTask.trim()) return

    if (!workspaceId) {
      setError('Chưa tìm thấy không gian cá nhân.')
      return
    }

    setError('')

    const { data, error } = await supabase
      .from('tasks')
      .insert({
        workspace_id: workspaceId,
        created_by: session.user.id,
        title: newTask.trim(),
        priority: newPriority,
        due_date: newDueDate || null,
        status: 'todo',
      })
      .select()
      .single()

    if (error) {
      setError(error.message)
      return
    }

    setTasks([
      ...tasks,
      {
  id: data.id,
  name: data.title,
  done: false,
  priority: data.priority,
  dueDate: data.due_date,
},
    ])

    setNewTask('')
    setNewDueDate('')
  }

   const toggleTask = async (id) => {
    const task = tasks.find(task => task.id === id)

    if (!task) return

    const newStatus = task.done ? 'todo' : 'done'

    const { error } = await supabase
      .from('tasks')
      .update({ status: newStatus })
      .eq('id', id)

    if (error) {
      setError(error.message)
      return
    }

    setTasks(tasks.map(task =>
      task.id === id
        ? { ...task, done: !task.done }
        : task
    ))
  }
  const deleteTask = async (id) => {
    const { error } = await supabase
      .from('tasks')
      .delete()
      .eq('id', id)

    if (error) {
      setError(error.message)
      return
    }

    setTasks(tasks.filter(task => task.id !== id))
  }
    const startEditingTask = (task) => {
    setEditingTask(task.id)
    setEditTaskName(task.name)
    setEditPriority(task.priority || 'medium')
    setEditDueDate(task.dueDate || '')
  }
  const saveEditedTask = async (id) => {
  if (!editTaskName.trim()) {
    setError('Tên công việc không được để trống.')
    return
  }

  const { error } = await supabase
    .from('tasks')
    .update({
      title: editTaskName.trim(),
      priority: editPriority,
      due_date: editDueDate || null,
    })
    .eq('id', id)

  if (error) {
    setError(error.message)
    return
  }

  setTasks(tasks.map(task =>
    task.id === id
      ? {
          ...task,
          name: editTaskName.trim(),
          priority: editPriority,
          dueDate: editDueDate || null,
        }
      : task
  ))

  setEditingTask(null)
  setError('')
}
  const menus = [
    { id: 'home', icon: '⌂', vi: 'Tổng quan', jp: 'ホーム' },
    { id: 'tasks', icon: '✓', vi: 'Công việc', jp: 'タスク' },
    { id: 'finance', icon: '¥', vi: 'Tài chính', jp: '家計管理' },
    { id: 'calendar', icon: '▦', vi: 'Lịch trình', jp: '予定' },
    { id: 'goals', icon: '◎', vi: 'Mục tiêu', jp: '目標' },
    { id: 'notes', icon: '▤', vi: 'Ghi chú', jp: 'ノート' },
  ]

  if (loading) {
    return <div className="app">Đang tải My Life OS...</div>
  }

  if (!session) {
    return (
      <div className="app">
        <main className="main">
          <section className="panel">
            <h1>◈ My Life OS</h1>
            <p>Đăng nhập vào không gian cá nhân của bạn</p>

            <form onSubmit={handleLogin}>
              <div className="add-task">
              
                <input
                  type="email"
                  placeholder="Email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  required
                />
              </div>

              <div className="add-task">
                <input
                  type="password"
                  placeholder="Mật khẩu"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  required
                />
              </div>

              {error && <p style={{ color: 'red' }}>{error}</p>}

              <button type="submit" disabled={loading}>
                Đăng nhập
              </button>
            </form>
          </section>
        </main>
      </div>
    )
  }

  return (
    <div className="app">
      <aside className="sidebar">
        <h2>◈ My Life OS</h2>
        <p className="sub">PERSONAL WORKSPACE</p>

        <div className="workspace">
          👤 {vi ? 'Không gian cá nhân' : '個人スペース'}
        </div>

        <div className="workspace">
          👥 {vi ? 'Không gian nhóm' : 'グループ'}
        </div>

        <nav>
          {menus.map(menu => (
            <button
              key={menu.id}
              className={page === menu.id ? 'active' : ''}
              onClick={() => setPage(menu.id)}
            >
              <span>{menu.icon}</span>
              {vi ? menu.vi : menu.jp}
            </button>
          ))}
        </nav>

        <button
          className="language"
          onClick={() => setLanguage(vi ? 'jp' : 'vi')}
        >
          🌐 {vi ? 'Tiếng Việt' : '日本語'}
        </button>

        <button onClick={handleLogout}>
          Đăng xuất
        </button>
      </aside>

      <main className="main">
        <header>
          <div>
            <p className="sub">PERSONAL DASHBOARD</p>
            <h1>
              {page === 'home'
                ? (vi ? 'Xin chào! 👋' : 'こんにちは！👋')
                : menus.find(m => m.id === page)?.[vi ? 'vi' : 'jp']}
            </h1>
          </div>
          <div className="avatar">K</div>
        </header>

        {error && <p style={{ color: 'red' }}>{error}</p>}

        {page === 'home' && (
          <>
            <p className="description">
              {vi
                ? 'Hãy bắt đầu ngày mới bằng những điều quan trọng.'
                : '今日も大切なことから始めましょう。'}
            </p>

            <section className="stats">
              <div className="card blue">
                <span>✓</span>
                <p>{vi ? 'Công việc còn lại' : '未完了タスク'}</p>
                <h2>{tasks.filter(t => !t.done).length}</h2>
              </div>

              <div className="card green">
                <span>¥</span>
                <p>{vi ? 'Chi tiêu tháng' : '今月の支出'}</p>
                <h2>¥0</h2>
              </div>

              <div className="card purple">
                <span>◎</span>
                <p>{vi ? 'Mục tiêu' : '目標'}</p>
                <h2>0%</h2>
              </div>
            </section>

            <section className="panel">
              <h2>{vi ? 'Việc cần làm hôm nay' : '今日のタスク'}</h2>

{tasks.map(task => (
  <div className="task" key={task.id}>
  {editingTask === task.id ? (
    <div className="task-edit-form">
      <input
        value={editTaskName}
        onChange={e => setEditTaskName(e.target.value)}
        placeholder={vi ? 'Tên công việc' : 'タスク名'}
      />

      <select
        value={editPriority}
        onChange={e => setEditPriority(e.target.value)}
      >
        <option value="high">{vi ? 'Cao' : '高'}</option>
        <option value="medium">{vi ? 'Trung bình' : '中'}</option>
        <option value="low">{vi ? 'Thấp' : '低'}</option>
      </select>
      <input
        type="date"
        value={editDueDate}
        onChange={e => setEditDueDate(e.target.value)}
      />
      <button onClick={() => saveEditedTask(task.id)}>
        {vi ? 'Lưu' : '保存'}
      </button>

      <button onClick={() => setEditingTask(null)}>
        {vi ? 'Hủy' : 'キャンセル'}
      </button>
    </div>
  ) : (
    <>
      <label>
        <input
          type="checkbox"
          checked={task.done}
          onChange={() => toggleTask(task.id)}
        />

        <span className={task.done ? 'completed' : ''}>
          {task.name}
        </span>

        {task.dueDate && (
          <span
  className={`due-date ${
    !task.done && isOverdue(task.dueDate) ? 'overdue' : ''
  }`}
>
  {vi ? 'Hạn: ' : '期限: '}{task.dueDate}
</span>
        )}
        <span className={`priority ${task.priority || 'medium'}`}>
          {task.priority === 'high'
            ? (vi ? 'Cao' : '高')
            : task.priority === 'low'
              ? (vi ? 'Thấp' : '低')
              : (vi ? 'Trung bình' : '中')}
        </span>
      </label>

      <div className="task-actions">
        <button
          className="edit-task"
          onClick={() => startEditingTask(task)}
        >
          {vi ? 'Sửa' : '編集'}
        </button>

        <button
          className="delete-task"
          onClick={() => deleteTask(task.id)}
        >
          ×
        </button>
      </div>
    </>
  )}
</div>
))}

<div className="add-task">
  <select
    value={newPriority}
    onChange={e => setNewPriority(e.target.value)}
  >
    <option value="high">{vi ? 'Cao' : '高'}</option>
    <option value="medium">{vi ? 'Trung bình' : '中'}</option>
    <option value="low">{vi ? 'Thấp' : '低'}</option>
  </select>
  <input
    type="date"
    value={newDueDate}
    onChange={e => setNewDueDate(e.target.value)}
  />
  <input
    value={newTask}
    onChange={e => setNewTask(e.target.value)}
    onKeyDown={e => e.key === 'Enter' && addTask()}
    placeholder={vi ? 'Thêm công việc...' : 'タスクを追加...'}
  />

  <button onClick={addTask}>+</button>
</div>
            </section>
          </>
        )}

        {page === 'tasks' && (
  <section className="panel">
    <h2>{vi ? 'Tất cả công việc' : 'すべてのタスク'}</h2>
<div className="task-filters">
  <button
    className={taskFilter === 'all' ? 'selected' : ''}
    onClick={() => setTaskFilter('all')}
  >
    {vi ? 'Tất cả' : 'すべて'}
  </button>

  <button
    className={taskFilter === 'todo' ? 'selected' : ''}
    onClick={() => setTaskFilter('todo')}
  >
    {vi ? 'Chưa hoàn thành' : '未完了'}
  </button>

  <button
    className={taskFilter === 'done' ? 'selected' : ''}
    onClick={() => setTaskFilter('done')}
  >
    {vi ? 'Đã hoàn thành' : '完了'}
  </button>
</div>
    <div className="task-list">
      {filteredTasks.map(task => (
        <div className="task" key={task.id}>
  {editingTask === task.id ? (
    <div className="task-edit-form">
      <input
        value={editTaskName}
        onChange={e => setEditTaskName(e.target.value)}
        placeholder={vi ? 'Tên công việc' : 'タスク名'}
      />

      <select
        value={editPriority}
        onChange={e => setEditPriority(e.target.value)}
      >
        <option value="high">{vi ? 'Cao' : '高'}</option>
        <option value="medium">{vi ? 'Trung bình' : '中'}</option>
        <option value="low">{vi ? 'Thấp' : '低'}</option>
      </select>
      <input
        type="date"
        value={editDueDate}
        onChange={e => setEditDueDate(e.target.value)}
      />
      <button onClick={() => saveEditedTask(task.id)}>
        {vi ? 'Lưu' : '保存'}
      </button>

      <button onClick={() => setEditingTask(null)}>
        {vi ? 'Hủy' : 'キャンセル'}
      </button>
    </div>
  ) : (
    <>
      <label>
        <input
          type="checkbox"
          checked={task.done}
          onChange={() => toggleTask(task.id)}
        />

        <span className={task.done ? 'completed' : ''}>
          {task.name}
        </span>

        {task.dueDate && (
          <span
  className={`due-date ${
    !task.done && isOverdue(task.dueDate) ? 'overdue' : ''
  }`}
>
  {vi ? 'Hạn: ' : '期限: '}{task.dueDate}
</span>
        )}
        <span className={`priority ${task.priority || 'medium'}`}>
          {task.priority === 'high'
            ? (vi ? 'Cao' : '高')
            : task.priority === 'low'
              ? (vi ? 'Thấp' : '低')
              : (vi ? 'Trung bình' : '中')}
        </span>
      </label>

      <div className="task-actions">
        <button
          className="edit-task"
          onClick={() => startEditingTask(task)}
        >
          {vi ? 'Sửa' : '編集'}
        </button>

        <button
          className="delete-task"
          onClick={() => deleteTask(task.id)}
        >
          ×
        </button>
      </div>
    </>
  )}
</div>
      ))}

      {filteredTasks.length === 0 && (
        <p>
          {vi ? 'Chưa có công việc nào.' : 'タスクはまだありません。'}
        </p>
      )}
    </div>
  </section>
)}

{page !== 'home' && page !== 'tasks' && (
  <section className="panel">
    <h2>{menus.find(m => m.id === page)?.[vi ? 'vi' : 'jp']}</h2>
    <p>
      {vi
        ? 'Phân hệ đã được tạo. Chúng ta sẽ tiếp tục hoàn thiện chức năng này.'
        : 'この機能は今後実装していきます。'}
    </p>
  </section>
)}

        <footer>MY LIFE OS · VERSION 1.0</footer>
      </main>
    </div>
  )
}

export default App
