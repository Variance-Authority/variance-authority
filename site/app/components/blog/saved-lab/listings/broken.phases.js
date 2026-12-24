import { faste } from 'faste'

export const createDraftMachine = (server) => faste()
  .withPhases(['saved', 'unsaved', 'saving'])
  .withMessages(
    ['type', 'save', 'arrived', 'failed'])
  .withState({ text: '' })

  //:
  .on('type', (form, text) => //: write
    form.setState({ text })) //: write
  .on('type', ['saved'], (form) => //: type
    form.transitTo('unsaved')) //: type
  .on('save', ['unsaved'], (form) => { //: save
    const sent = form.state.text //: save
    form.transitTo('saving') //: save
    server.put(sent).then( //: put
      () => form.trigger('arrived', sent),
      () => form.trigger('failed'),
    )
  })
  .on('arrived', ['saving'], (form) => //: arrived
    form.transitTo('saved')) //: arrived
  .on('failed', ['saving'], (form) => //: failed
    form.transitTo('unsaved')) //: failed
  //:

  .create()
  .start('saved')
