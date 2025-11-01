import { useState, useEffect } from 'react';
import ImageUploader from './components/ImageUploader';
import ImageGallery from './components/ImageGallery';
import AnalysisPanel from './components/AnalysisPanel';
import Header from './components/Header';
import { useImageStore } from './store/imageStore';

function App() {
  const { images, addImage, selectedImageId } = useImageStore();

  // Initialize dark mode from localStorage or system preference
  const [darkMode, setDarkMode] = useState(() => {
    const storedPreference = localStorage.getItem('glimpse-dark-mode');
    return storedPreference === 'true' ||
           (storedPreference === null && window.matchMedia('(prefers-color-scheme: dark)').matches);
  });

  useEffect(() => {
    // Ensure the dark class is set correctly on mount
    if (darkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }

    // Check for image from extension (URL params)
    const params = new URLSearchParams(window.location.search);
    const imageData = params.get('image');
    const imageUrl = params.get('imageUrl');
    const mode = params.get('mode');
    const language = params.get('language');

    // Handle base64 image data (old method - kept for compatibility)
    if (imageData) {
      addImage({
        data: imageData,
        name: 'From Extension',
        source: 'extension',
        mode: mode || 'translate',
        language: language || 'en'
      });
    }
    // Handle image URL (new method - avoids 431 error)
    else if (imageUrl) {
      // Fetch and convert the image just like URL input
      fetch(imageUrl)
        .then(response => response.blob())
        .then(blob => {
          const reader = new FileReader();
          reader.onloadend = () => {
            addImage({
              data: reader.result,
              name: 'From Extension',
              source: 'extension',
              type: blob.type,
              mode: mode || 'translate',
              language: language || 'en'
            });
          };
          reader.readAsDataURL(blob);
        })
        .catch(error => {
          console.error('Failed to load image from extension URL:', error);
          // Show error to user
          alert('Failed to load image from extension. The image may be from a different domain or blocked by CORS policy.');
        });
    }
  }, [addImage]);

  const toggleDarkMode = () => {
    const newMode = !darkMode;
    console.log('[Glimpse] Toggling dark mode:', darkMode, '->', newMode);

    setDarkMode(newMode);
    localStorage.setItem('glimpse-dark-mode', String(newMode));

    // Update the class on the document element
    if (newMode) {
      document.documentElement.classList.add('dark');
      console.log('[Glimpse] Dark mode enabled');
    } else {
      document.documentElement.classList.remove('dark');
      console.log('[Glimpse] Light mode enabled');
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-gray-50 dark:bg-gray-900">
      <Header darkMode={darkMode} toggleDarkMode={toggleDarkMode} />

      <main className="flex-1 container mx-auto px-4 py-8">
        {images.length === 0 ? (
          <div className="max-w-4xl mx-auto">
            <ImageUploader />
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 h-full">
            <div className="lg:col-span-1">
              <ImageGallery />
              <div className="mt-4">
                <ImageUploader compact />
              </div>
            </div>
            <div className="lg:col-span-2">
              {selectedImageId && <AnalysisPanel />}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default App;
