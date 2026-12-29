/** What the addon says of text a change inserted (`native/src/select_record_erased.rs`). */
export interface NativeInsertedText {
  bindsOnly?(added: string): boolean;
}
