import KitchnCore
import SwiftUI

@main
struct KitchnApp: App {
  @State private var status = ServiceStatus(api: .current)

  var body: some Scene {
    WindowGroup {
      HomeView(status: status)
    }
  }
}
