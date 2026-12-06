import React from 'react';
import { NavLink, Routes, Route, Navigate, Link, useLocation } from 'react-router-dom';
import Discover from './pages/Discover';
import Detail from './pages/Detail';
import Saved from './pages/Saved';
import Plan from './pages/Plan';
import { Account, AuthForm, RequireAuth } from './pages/Account';
import { useAuth } from './contexts/AuthContext';
import { useRecipes } from './contexts/RecipeContext';

export default function App() {
  const { saved, storageError } = useRecipes();
  const auth = useAuth();
  const { pathname } = useLocation();
  const showNotice = auth?.notice && (auth.user ? pathname.startsWith('/account') : pathname === '/login');
  return <>
    <a className="skip" href="#main">Skip to content</a>
    <header>
      <Link className="brand" to="/recipes">Campus<span>Bites</span></Link>
      <nav aria-label="Main navigation">
        <NavLink to="/recipes" end>Discover</NavLink>
        <NavLink to="/saved">Saved ({saved.length})</NavLink>
        <NavLink to="/plan">Meal plan</NavLink>
        {auth && <NavLink to="/account">Account</NavLink>}
      </nav>
    </header>
    <main id="main">
      {storageError && <p role="alert">Browser storage is unavailable. Changes will last only for this session.</p>}
      {showNotice && <p className="account-notice" role="status">{auth.notice}</p>}
      <Routes>
        <Route path="/" element={<Navigate to="/recipes" replace />} />
        <Route path="/recipes" element={<Discover />} />
        <Route path="/recipes/:recipeId" element={<Detail />} />
        <Route path="/saved" element={<Saved />} />
        <Route path="/plan" element={<Plan />} />
        {auth && <>
          <Route path="/login" element={<AuthForm key="login" />} />
          <Route path="/register" element={<AuthForm key="register" register />} />
          <Route element={<RequireAuth />}>
            <Route path="/account" element={<Account />} />
            <Route path="/account/session" element={<Account session />} />
          </Route>
        </>}
        <Route path="*" element={<section><h1>Page not found</h1><p>That page is not on the menu.</p>
          <Link to="/recipes">Discover recipes</Link></section>} />
      </Routes>
    </main>
    <footer>Built for student kitchens. Recipes from <a href="https://www.themealdb.com/">TheMealDB</a>. Check ingredients for allergens. No nutrition or pricing estimates.</footer>
  </>;
}
