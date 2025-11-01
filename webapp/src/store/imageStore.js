import { create } from 'zustand';

export const useImageStore = create((set, get) => ({
  images: [],
  selectedImageId: null,
  processingMode: 'translate',
  targetLanguage: 'en',

  addImage: (imageData) => {
    const id = Date.now().toString();
    const newImage = {
      id,
      ...imageData,
      timestamp: Date.now(),
      result: null,
      processing: false,
    };

    set((state) => ({
      images: [...state.images, newImage],
      selectedImageId: id,
    }));

    return id;
  },

  removeImage: (id) => {
    set((state) => {
      const newImages = state.images.filter((img) => img.id !== id);
      const newSelectedId = state.selectedImageId === id
        ? (newImages.length > 0 ? newImages[0].id : null)
        : state.selectedImageId;

      return {
        images: newImages,
        selectedImageId: newSelectedId,
      };
    });
  },

  selectImage: (id) => {
    set({ selectedImageId: id });
  },

  updateImageResult: (id, result) => {
    set((state) => ({
      images: state.images.map((img) =>
        img.id === id ? { ...img, result, processing: false } : img
      ),
    }));
  },

  setProcessing: (id, processing) => {
    set((state) => ({
      images: state.images.map((img) =>
        img.id === id ? { ...img, processing } : img
      ),
    }));
  },

  setProcessingMode: (mode) => {
    set({ processingMode: mode });
  },

  setTargetLanguage: (language) => {
    set({ targetLanguage: language });
  },

  clearAll: () => {
    set({ images: [], selectedImageId: null });
  },
}));
