// Calendar export utilities
// Export events to Google Calendar, Apple Calendar, Outlook, etc.

/**
 * Parse date and time strings to create a Date object
 * @param {string} dateStr - Date string (e.g., "2024-03-15", "March 15, 2024")
 * @param {string} timeStr - Time string (e.g., "2:00 PM", "14:00")
 * @returns {Date} - Parsed date object
 */
function parseDateTime(dateStr, timeStr) {
  let dateObj;

  // Try to parse date string
  try {
    // Handle various date formats
    dateObj = new Date(dateStr);

    // If time is provided, parse and set it
    if (timeStr) {
      const timeMatch = timeStr.match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
      if (timeMatch) {
        let hours = parseInt(timeMatch[1]);
        const minutes = parseInt(timeMatch[2]);
        const meridian = timeMatch[3];

        // Convert to 24-hour format
        if (meridian) {
          if (meridian.toUpperCase() === 'PM' && hours !== 12) {
            hours += 12;
          } else if (meridian.toUpperCase() === 'AM' && hours === 12) {
            hours = 0;
          }
        }

        dateObj.setHours(hours, minutes, 0, 0);
      }
    }
  } catch (e) {
    // Fallback to current date
    dateObj = new Date();
    console.warn('Failed to parse date:', dateStr, e);
  }

  return dateObj;
}

/**
 * Format date for iCalendar format (YYYYMMDDTHHMMSSZ)
 * @param {Date} date - Date object
 * @returns {string} - Formatted date string
 */
function formatICalDate(date) {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  const hours = String(date.getUTCHours()).padStart(2, '0');
  const minutes = String(date.getUTCMinutes()).padStart(2, '0');
  const seconds = String(date.getUTCSeconds()).padStart(2, '0');

  return `${year}${month}${day}T${hours}${minutes}${seconds}Z`;
}

/**
 * Create ICS (iCalendar) file content
 * @param {Object} event - Event details
 * @returns {string} - ICS file content
 */
function createICS(event) {
  const startDate = parseDateTime(event.date, event.time);
  const endDate = new Date(startDate.getTime() + 60 * 60 * 1000); // Default 1 hour duration

  const ics = `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Glimpse//Event Export//EN
CALSCALE:GREGORIAN
METHOD:PUBLISH
BEGIN:VEVENT
UID:${Date.now()}@glimpse.app
DTSTAMP:${formatICalDate(new Date())}
DTSTART:${formatICalDate(startDate)}
DTEND:${formatICalDate(endDate)}
SUMMARY:${event.name || 'Event'}
DESCRIPTION:${event.description || ''}
LOCATION:${event.location || ''}
STATUS:CONFIRMED
SEQUENCE:0
END:VEVENT
END:VCALENDAR`;

  return ics;
}

/**
 * Export event to Google Calendar
 * @param {Object} event - Event details
 */
export function exportToGoogleCalendar(event) {
  const startDate = parseDateTime(event.date, event.time);
  const endDate = new Date(startDate.getTime() + 60 * 60 * 1000);

  // Format for Google Calendar URL
  const formatGoogleDate = (date) => {
    return date.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  };

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: event.name || 'Event',
    dates: `${formatGoogleDate(startDate)}/${formatGoogleDate(endDate)}`,
    details: event.description || '',
    location: event.location || ''
  });

  const url = `https://calendar.google.com/calendar/render?${params.toString()}`;
  window.open(url, '_blank');

  return {
    success: true,
    message: 'Opening Google Calendar...'
  };
}

/**
 * Export event as ICS file (works with Apple Calendar, Outlook, etc.)
 * @param {Object} event - Event details
 */
export function exportAsICS(event) {
  const icsContent = createICS(event);
  const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${(event.name || 'event').replace(/[^a-z0-9]/gi, '_')}.ics`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  return {
    success: true,
    message: 'ICS file downloaded. Open it to add to your calendar.'
  };
}

/**
 * Export event to Outlook Calendar
 * @param {Object} event - Event details
 */
export function exportToOutlook(event) {
  const startDate = parseDateTime(event.date, event.time);
  const endDate = new Date(startDate.getTime() + 60 * 60 * 1000);

  // Format for Outlook URL
  const formatOutlookDate = (date) => {
    return date.toISOString();
  };

  const params = new URLSearchParams({
    path: '/calendar/action/compose',
    rru: 'addevent',
    subject: event.name || 'Event',
    startdt: formatOutlookDate(startDate),
    enddt: formatOutlookDate(endDate),
    body: event.description || '',
    location: event.location || ''
  });

  const url = `https://outlook.live.com/calendar/0/deeplink/compose?${params.toString()}`;
  window.open(url, '_blank');

  return {
    success: true,
    message: 'Opening Outlook Calendar...'
  };
}

/**
 * Copy event details to clipboard
 * @param {Object} event - Event details
 */
export async function copyEventDetails(event) {
  const startDate = parseDateTime(event.date, event.time);

  const text = `Event: ${event.name || 'Untitled Event'}
Date: ${event.date || 'TBD'}
Time: ${event.time || 'TBD'}
Location: ${event.location || 'TBD'}
Description: ${event.description || 'No description'}

Formatted Date: ${startDate.toLocaleString()}`;

  try {
    await navigator.clipboard.writeText(text);
    return {
      success: true,
      message: 'Event details copied to clipboard!'
    };
  } catch (error) {
    throw new Error('Failed to copy event details');
  }
}

/**
 * Open location in Google Maps
 * @param {string} location - Location/address string
 */
export function openInGoogleMaps(location) {
  if (!location) {
    throw new Error('No location provided');
  }

  const url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location)}`;
  window.open(url, '_blank');

  return {
    success: true,
    message: 'Opening in Google Maps...'
  };
}

/**
 * Copy address to clipboard
 * @param {Object} address - Address object
 */
export async function copyAddress(address) {
  const fullAddress = address.fullAddress ||
    `${address.street || ''}, ${address.city || ''}, ${address.state || ''} ${address.zip || ''}`.trim();

  try {
    await navigator.clipboard.writeText(fullAddress);
    return {
      success: true,
      message: 'Address copied to clipboard!'
    };
  } catch (error) {
    throw new Error('Failed to copy address');
  }
}

/**
 * Parse event data and validate required fields
 * @param {Object} event - Raw event object
 * @returns {Object} - Validated event object
 */
export function validateEvent(event) {
  if (!event) {
    throw new Error('No event data provided');
  }

  if (!event.name && !event.title) {
    throw new Error('Event name is required');
  }

  return {
    name: event.name || event.title,
    date: event.date || new Date().toISOString().split('T')[0],
    time: event.time || '12:00 PM',
    location: event.location || '',
    description: event.description || ''
  };
}
