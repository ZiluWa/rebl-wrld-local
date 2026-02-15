/**
 * Branch/tree utilities for chat branching.
 * Exposes window.BranchUtils as an IIFE.
 */
window.BranchUtils = (() => {

    /** Generate a new UUID */
    function newId() {
        return crypto.randomUUID();
    }

    /** Build a Map<id, msg> for O(1) lookups */
    function buildIndex(messages) {
        const map = new Map();
        for (const msg of messages) {
            if (msg.id) map.set(msg.id, msg);
        }
        return map;
    }

    /** Trace from leafId back to root via parentId, then reverse → ordered path */
    function getActivePath(messages, leafId) {
        if (!leafId) return [];
        const index = buildIndex(messages);
        const path = [];
        let current = index.get(leafId);
        while (current) {
            path.push(current);
            current = current.parentId ? index.get(current.parentId) : null;
        }
        path.reverse();
        return path;
    }

    /** Get all messages whose parentId === the given id */
    function getChildren(messages, parentId) {
        return messages.filter(m => m.parentId === parentId);
    }

    /** Get all messages sharing the same parentId as the given message, sorted by timestamp */
    function getSiblings(messages, messageId) {
        const index = buildIndex(messages);
        const msg = index.get(messageId);
        if (!msg) return [];
        const siblings = messages.filter(m => m.parentId === msg.parentId && m.type === msg.type);
        siblings.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
        return siblings;
    }

    /** Follow the most-recent child at each level to find the deepest leaf */
    function findLatestLeaf(messages, nodeId) {
        const childrenByParent = new Map();
        for (const m of messages) {
            if (!m.parentId) continue;
            if (!childrenByParent.has(m.parentId)) childrenByParent.set(m.parentId, []);
            childrenByParent.get(m.parentId).push(m);
        }

        let currentId = nodeId;
        while (true) {
            const children = childrenByParent.get(currentId);
            if (!children || children.length === 0) break;
            // Pick the most recent child
            children.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
            currentId = children[0].id;
        }
        return currentId;
    }

    /**
     * Migrate legacy messages (no id/parentId) to have synthetic IDs.
     * Legacy messages get ids: legacy-0, legacy-1, ... chained linearly.
     * Already-migrated messages (with id) are left untouched.
     * Returns the full array with all messages having id + parentId.
     */
    function migrateLegacy(messages) {
        let lastId = null;
        let legacyIndex = 0;

        for (const msg of messages) {
            if (!msg.id) {
                msg.id = `legacy-${legacyIndex}`;
                msg.parentId = lastId;
                legacyIndex++;
            } else if (msg.parentId === undefined) {
                // Has id but missing parentId — chain to last
                msg.parentId = lastId;
            }
            lastId = msg.id;
        }

        return messages;
    }

    return { newId, buildIndex, getActivePath, getChildren, getSiblings, findLatestLeaf, migrateLegacy };
})();
