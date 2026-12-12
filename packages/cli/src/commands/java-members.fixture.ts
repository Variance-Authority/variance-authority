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
