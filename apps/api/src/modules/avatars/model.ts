import { t } from 'elysia';

export const avatarParams = t.Object({ id: t.String() });

export const uploadAvatarBody = t.Object({ file: t.File() });

// The relative serve URL stored in the owner's image column, returned after an upload.
export const AvatarResponse = t.Object({ image: t.String() });
