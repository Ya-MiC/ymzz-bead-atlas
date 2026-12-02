import React from 'react'
import ReactDOM from 'react-dom/client'
import { DownloadPage } from './DownloadPage.tsx'
import '../styles/tokens.css'
import '../styles/global.css'

const root = document.getElementById('root')
if (!root) throw new Error('Root element #root was not found')

ReactDOM.createRoot(root).render(
  <React.StrictMode>
    <DownloadPage />
  </React.StrictMode>,
)
