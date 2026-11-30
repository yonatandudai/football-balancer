import { NUM_TEAMS } from './constants.js'
import { usePathname } from './router.js'
import Home from './pages/Home.jsx'
import GroupPage from './pages/group/GroupPage.jsx'
import './App.css'

export default function App() {
  const path = usePathname()
  const slug = path.match(/^\/g\/([A-Za-z0-9_-]+)\/?$/)?.[1]

  return (
    <div className="app">
      <header className="app-header">
        <h1>⚽ מאזן קבוצות כדורגל</h1>
        <p className="subtitle">
          בנו קבוצות הוגנות על ידי חלוקת השחקנים ל-{NUM_TEAMS} קבוצות מאוזנות לפי דירוג.
        </p>
      </header>
      {slug ? <GroupPage key={slug} slug={slug} /> : <Home />}
    </div>
  )
}
