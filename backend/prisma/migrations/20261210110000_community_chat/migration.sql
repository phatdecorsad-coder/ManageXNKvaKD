CREATE TABLE "CommunityMessage" (
 "id" TEXT PRIMARY KEY, "senderId" TEXT NOT NULL, "recipientId" TEXT, "body" TEXT NOT NULL, "kind" TEXT NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "readAt" TIMESTAMP(3), "fileName" TEXT, "mime" TEXT, "fileSize" INTEGER
);
CREATE INDEX "CommunityMessage_recipientId_createdAt_id_idx" ON "CommunityMessage"("recipientId","createdAt","id");
CREATE INDEX "CommunityMessage_senderId_recipientId_createdAt_idx" ON "CommunityMessage"("senderId","recipientId","createdAt");
CREATE TABLE "CommunityAttachment" (
 "messageId" TEXT PRIMARY KEY REFERENCES "CommunityMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE, "data" BYTEA NOT NULL
);
CREATE TABLE "CommunityReaction" (
 "messageId" TEXT NOT NULL REFERENCES "CommunityMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "userId" TEXT NOT NULL, "emoji" TEXT NOT NULL, PRIMARY KEY ("messageId","userId")
);
CREATE TABLE "CommunityPresence" ("userId" TEXT PRIMARY KEY,"seenAt" TIMESTAMP(3) NOT NULL);
CREATE TABLE "CommunityCall" (
 "id" TEXT PRIMARY KEY,"callerId" TEXT NOT NULL,"calleeId" TEXT NOT NULL,"mode" TEXT NOT NULL,"status" TEXT NOT NULL,
 "offer" JSONB NOT NULL,"answer" JSONB,"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,"updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "CommunityCall_calleeId_status_createdAt_idx" ON "CommunityCall"("calleeId","status","createdAt");
CREATE INDEX "CommunityCall_callerId_status_createdAt_idx" ON "CommunityCall"("callerId","status","createdAt");
