import KitchnCore
import SwiftUI

@main
struct KitchnApp: App {
  @State private var session = AppSession(api: .current)

  var body: some Scene {
    WindowGroup {
      RootView(session: session)
    }
  }
}
