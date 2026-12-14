/**
 * A Gradle workspace whose one Java class declares a field and a method, each
 * with a `/** *\/` above it: what the member questions of `symbol`, `search`
 * and `orient` are asked about.
 */

/** The class's path in the workspace. */
export const ACCOUNTS = 'lib/src/main/java/p/Accounts.java';

/** The workspace's files, by path: the field is on line 5, the method on lines 7 to 9. */
export const JAVA_MEMBERS: Readonly<Record<string, string>> = {
  'settings.gradle': "include 'lib'\n",
  'lib/build.gradle': "plugins { id 'java' }\n",
  [ACCOUNTS]: [
    'package p;',
    '/** Account operations. */',
    'public class Accounts {',
    '    /** The ledger the accounts write to. */',
    '    private final String ledgerName = "main";',
    '    /** Closes an account and settles its balance. */',
    '    public void closeAndSettle(String id) {',
    '        String settled = id;',
    '    }',
    '}',
    '',
  ].join('\n'),
};

/** A Java class holding a nested one: what a member type and its own members are asked about by. */
export const LIMITS = 'lib/src/main/java/p/Limits.java';

/**
 * {@link JAVA_MEMBERS} with {@link LIMITS} beside it: the nested class on line
 * 5, its constant on line 7, and its method on lines 8 to 10.
 */
export const NESTED_MEMBERS: Readonly<Record<string, string>> = {
  ...JAVA_MEMBERS,
  [LIMITS]: [
    'package p;',
    '/** Limits of the service. */',
    'public final class Limits {',
    '    /** Limits that apply to paged reads. */',
    '    public static final class PagedReadLimits {',
    '        /** The most rows one page returns. */',
    '        public static final int MAX_PAGE = 100;',
    '        int clamp(int asked) {',
    '            return Math.min(asked, MAX_PAGE);',
    '        }',
    '    }',
    '}',
    '',
  ].join('\n'),
};
