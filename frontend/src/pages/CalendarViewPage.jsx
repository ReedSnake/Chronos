import { useParams } from 'react-router-dom';
import { useAuth } from '../features/auth/AuthContext';
import { CalendarWorkspace } from '../features/calendars/CalendarWorkspace';

export function CalendarViewPage() {
  const { user } = useAuth();
  const { calendarId } = useParams();

  return <CalendarWorkspace key={`${user?.id || 'anonymous'}:${calendarId || 'default'}`} />;
}
