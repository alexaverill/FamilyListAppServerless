import { getCurrentUser, fetchAuthSession } from 'aws-amplify/auth';
import { user, token, authReady } from '$lib/stores/user';

export async function refreshSession() {
	try {
		const currentUser = await getCurrentUser();
		const session = await fetchAuthSession();
		user.set(currentUser);
		token.set(session.tokens?.accessToken ?? null);
		authReady.set(true);
		return { user: currentUser, token: session.tokens?.accessToken ?? null };
	} catch (e) {
		user.set(null);
		token.set(null);
		authReady.set(true);
		return null;
	}
}

export async function requireAuth() {
	const session = await refreshSession();
	return session;
}
