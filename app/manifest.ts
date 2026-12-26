import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Daily Habit Tracker',
    short_name: 'HabitFlow',
    description: 'Daily habit tracking, gym progressive overload logging, and personal analytics.',
    start_url: '/dashboard',
    display: 'standalone',
    background_color: '#090A0F',
    theme_color: '#4f46e5',
    icons: [
      {
        src: '/icon.png',
        sizes: '512x512',
        type: 'image/png',
      },
      {
        src: '/apple-icon.png',
        sizes: '180x180',
        type: 'image/png',
      },
    ],
  };
}
