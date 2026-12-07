import React from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import LoginPage from './pages/LoginPage'
import RegisterPage from './pages/RegisterPage'
import AriaHome from './pages/AriaHome'
import { HOME_PATH, isSignedIn } from './lib/session'

function App() {
  return (
    <Routes>
      <Route path='/login' element={<LoginPage />} />
      <Route path='/register' element={<RegisterPage />} />
      <Route path={HOME_PATH} element={<AriaHome />} />
      <Route path='*' element={<Navigate to={isSignedIn() ? HOME_PATH : '/login'} replace />} />
    </Routes>
  )
}

export default App
