// What Java calls. (Core.java) Text goes across as bytes, because Java's own "UTF-8" isn't quite UTF-8.
#include <jni.h>
#include <stdlib.h>
#include <string.h>
#include "_cgo_export.h"

static jbyteArray give(JNIEnv *e, char *s) {
	jsize n = (jsize)strlen(s);
	jbyteArray b = (*e)->NewByteArray(e, n);
	(*e)->SetByteArrayRegion(e, b, 0, n, (jbyte *)s);
	EPFree(s);
	return b;
}
static char *take(JNIEnv *e, jbyteArray b) {
	jsize n = (*e)->GetArrayLength(e, b);
	char *s = malloc((size_t)n + 1);
	(*e)->GetByteArrayRegion(e, b, 0, n, (jbyte *)s);
	s[n] = 0;
	return s;
}

JNIEXPORT jbyteArray JNICALL Java_xyz_etworks_edxplayer_Core_start(JNIEnv *e, jclass c, jbyteArray want) {
	char *w = take(e, want), *r = EPStart(w);
	free(w);
	return give(e, r);
}
JNIEXPORT jbyteArray JNICALL Java_xyz_etworks_edxplayer_Core_wake(JNIEnv *e, jclass c) { return give(e, EPWake()); }
JNIEXPORT void JNICALL Java_xyz_etworks_edxplayer_Core_link(JNIEnv *e, jclass c, jbyteArray link) {
	char *l = take(e, link);
	EPLink(l);
	free(l);
}
