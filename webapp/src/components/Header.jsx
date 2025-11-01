import React from 'react';

const Header = ({ darkMode, toggleDarkMode }) => {
  return (
    <header className="bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 shadow-sm">
      <div className="container mx-auto px-4 py-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <svg className="w-8 h-8 text-primary-500 dark:text-primary-300" viewBox="0 0 489 473" fill="none">
              <circle cx="244.5" cy="236.5" r="200" stroke="currentColor" strokeWidth="40" fill="none"/>
              <circle cx="244.5" cy="236.5" r="170" stroke="currentColor" strokeWidth="15" fill="none"/>
              <path d="M244.5 66.5 L344.5 236.5 L244.5 406.5 L144.5 236.5 Z" fill="currentColor"/>
              <path d="M244.5 66.5 L424.5 236.5 L244.5 406.5 Z" stroke="currentColor" strokeWidth="25" fill="none"/>
              <path d="M244.5 66.5 L64.5 236.5 L244.5 406.5 Z" stroke="currentColor" strokeWidth="25" fill="none"/>
              <path d="M64.5 236.5 L244.5 66.5 L424.5 236.5" stroke="currentColor" strokeWidth="25" fill="none"/>
              <path d="M64.5 236.5 L244.5 406.5 L424.5 236.5" stroke="currentColor" strokeWidth="25" fill="none"/>
            </svg>
            <div>
              <h1 className="text-2xl font-bold text-gradient-primary">Glimpse</h1>
              <p className="text-xs text-gray-500 dark:text-gray-400 uppercase tracking-wider">Lens for Images</p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <button
              onClick={toggleDarkMode}
              className="p-2 rounded-lg bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors text-gray-900 dark:text-white"
              aria-label="Toggle dark mode"
              title={darkMode ? "Switch to light mode" : "Switch to dark mode"}
            >
              {darkMode ? (
                // Sun icon for light mode
                <svg className="w-5 h-5 text-gray-900 dark:text-yellow-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z" />
                </svg>
              ) : (
                // Moon icon for dark mode
                <svg className="w-5 h-5 text-gray-700 dark:text-gray-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" />
                </svg>
              )}
            </button>
          </div>
        </div>
      </div>
    </header>
  );
};

export default Header;
