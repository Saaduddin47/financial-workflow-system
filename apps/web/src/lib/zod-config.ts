import { z } from 'zod';

// Zod would otherwise try to generate code, which the content security policy blocks and reports.
// This has to be the first import of the app, because schemas read the setting when they are created.
z.config({ jitless: true });
