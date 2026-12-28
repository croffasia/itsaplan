import dynamic from 'next/dynamic';

// The new project form of the sidebar. The sidebar is on every page, so the form loads only when
// it opens.
export default dynamic(() => import('./NewProjectModal'));
